from __future__ import annotations
import json
import logging
import re
from typing import Any, Dict, List, Optional
from groq import Groq
from app.core.config import get_settings
from app.services.skill_suggester import suggest_skills
from app.utils.build_cv_helpers import normalize_section_array

logger = logging.getLogger(__name__)


class BuildCVAIService:
    def __init__(self) -> None:
        self._settings = get_settings()

    def _groq_client(self) -> Groq:
        return Groq(api_key=self._settings.groq_api_key)

    def _safe_json(self, value: Any, max_chars: int | None = None) -> str:
        text = json.dumps(value, default=str)
        if max_chars is not None:
            return text[:max_chars]
        return text

    def _parse_json_content(self, content: Any) -> Optional[Dict[str, Any]]:
        if not isinstance(content, str):
            return None

        raw = content.strip()
        candidates = [raw]

        if raw.startswith("```"):
            fenced = re.sub(r"^```(?:json)?\s*|\s*```$", "", raw, flags=re.IGNORECASE | re.DOTALL).strip()
            if fenced:
                candidates.append(fenced)

        start = raw.find("{")
        end = raw.rfind("}")
        if start != -1 and end != -1 and end > start:
            candidates.append(raw[start:end + 1])

        for candidate in candidates:
            try:
                parsed = json.loads(candidate)
                if isinstance(parsed, dict):
                    return parsed
            except Exception:
                continue
        return None

    def _fallback_with_reason(self, fallback: Dict[str, Any], reason: str, details: Optional[str] = None) -> Dict[str, Any]:
        result = dict(fallback)
        metadata = result.get("metadata")
        result["metadata"] = dict(metadata) if isinstance(metadata, dict) else {}
        result["metadata"]["source"] = "fallback"
        result["metadata"]["reason"] = reason
        if details:
            result["metadata"]["details"] = details[:300]
        return result

    def _coerce_plain_text_result(self, content: Any) -> Optional[Dict[str, Any]]:
        if not isinstance(content, str):
            return None
        text = content.strip()
        if not text:
            return None
        return {
            "content": text,
            "items": [],
            "metadata": {
                "source": "groq",
                "format": "plain_text",
            },
        }

    async def _run_json_prompt(
        self,
        system_prompt: str,
        user_prompt: str,
        fallback: Dict[str, Any],
        max_tokens: int = 900,
    ) -> Dict[str, Any]:
        if not self._settings.groq_api_key:
            return self._fallback_with_reason(fallback, "missing_groq_api_key")

        try:
            client = self._groq_client()
            completion = client.chat.completions.create(
                model=self._settings.groq_model,
                messages=[
                    {"role": "system", "content": system_prompt},
                    {"role": "user", "content": user_prompt},
                ],
                temperature=0.2,
                max_completion_tokens=max_tokens,
                top_p=1,
                stream=False,
            )
            content = completion.choices[0].message.content
            parsed = self._parse_json_content(content)
            if parsed is not None:
                metadata = parsed.get("metadata")
                parsed["metadata"] = dict(metadata) if isinstance(metadata, dict) else {}
                parsed["metadata"].setdefault("source", "groq")
                return parsed
            plain_text = self._coerce_plain_text_result(content)
            if plain_text is not None:
                logger.warning("Groq returned plain text instead of JSON for Build CV AI suggestion")
                return plain_text
            logger.warning("Groq returned non-JSON content for Build CV AI suggestion", extra={"raw_preview": str(content)[:300]})
            return self._fallback_with_reason(fallback, "invalid_groq_json", str(content))
        except Exception as exc:
            logger.exception("Groq request failed for Build CV AI suggestion")
            return self._fallback_with_reason(fallback, "groq_request_failed", str(exc))

    def _joined_roles(self, cv_doc: Dict[str, Any]) -> str:
        experiences = normalize_section_array(cv_doc.get("work_experience"))
        roles = [item.get("role", "") for item in experiences if item.get("role")]
        return ", ".join(roles)

    async def generate_summary(self, cv_doc: Dict[str, Any], job_description: Optional[str], tone: str) -> Dict[str, Any]:
        target = cv_doc.get("target", {}) if isinstance(cv_doc.get("target"), dict) else {}
        personal = cv_doc.get("personal_info", {}) if isinstance(cv_doc.get("personal_info"), dict) else {}
        experiences = normalize_section_array(cv_doc.get("work_experience"))

        fallback_summary = target.get("summary") or f"Experienced professional with background in {self._joined_roles(cv_doc) or 'multiple domains'}."
        fallback = {
            "summary": fallback_summary,
            "improvements": [
                "Keep summary concise (3-4 lines)",
                "Emphasize measurable impact and relevant skills",
            ],
        }

        system = (
            "You are a CV writing assistant. Return strict JSON with keys summary and improvements. "
            "Do not fabricate employers, roles, or achievements."
        )
        user = (
            f"Tone: {tone}\n"
            f"Name: {personal.get('full_name', '')}\n"
            f"Target role: {target.get('target_role', '')}\n"
            f"Current summary: {target.get('summary', '')}\n"
            f"Work experience: {self._safe_json(experiences, 5000)}\n"
            f"Job description: {job_description or ''}"
        )

        result = await self._run_json_prompt(system, user, fallback)
        result.setdefault("summary", fallback["summary"])
        result.setdefault("improvements", fallback["improvements"])
        return result

    async def rewrite_experience(self, cv_doc: Dict[str, Any], experience_id: Optional[str], target_role: Optional[str]) -> Dict[str, Any]:
        experiences = normalize_section_array(cv_doc.get("work_experience"))
        selected = None

        if experience_id:
            for item in experiences:
                if item.get("id") == experience_id:
                    selected = item
                    break
        if not selected and experiences:
            selected = experiences[0]

        if not selected:
            return {
                "experience_id": None,
                "ai_generated_bullets": [],
                "note": "No work experience found",
            }

        raw_points = selected.get("bullets") or []
        fallback_bullets = [re.sub(r"\s+", " ", point).strip() for point in raw_points if point][:8]

        fallback = {
            "experience_id": selected.get("id"),
            "bullets": fallback_bullets,
        }

        system = (
            "Rewrite experience bullets to be concise and impact-focused. "
            "Return strict JSON with keys experience_id and bullets. "
            "Do not invent metrics if not present."
        )
        user = (
            f"Target role: {target_role or ''}\n"
            f"Experience: {self._safe_json(selected)}"
        )

        result = await self._run_json_prompt(system, user, fallback)
        result["experience_id"] = selected.get("id")
        if not isinstance(result.get("bullets"), list):
            result["bullets"] = fallback_bullets
        return result

    async def suggest_skills(self, cv_doc: Dict[str, Any], job_description: Optional[str], max_skills: int) -> Dict[str, Any]:
        text_parts: List[str] = []
        target = cv_doc.get("target", {}) if isinstance(cv_doc.get("target"), dict) else {}
        text_parts.append(target.get("summary") or "")

        for experience in normalize_section_array(cv_doc.get("work_experience")):
            text_parts.append(experience.get("role") or "")
            text_parts.extend(experience.get("bullets") or [])

        source_text = "\n".join(text_parts)
        fallback_skills = suggest_skills(source_text, job_description)[:max_skills]
        fallback = {"skills": fallback_skills}

        system = (
            "Suggest CV skills based on profile and target role. "
            "Return strict JSON with key skills as array of short skills."
        )
        user = (
            f"Profile text: {source_text[:5000]}\n"
            f"Job description: {job_description or ''}\n"
            f"Max skills: {max_skills}"
        )

        result = await self._run_json_prompt(system, user, fallback)
        skills = result.get("skills")
        if not isinstance(skills, list):
            skills = fallback_skills
        result["skills"] = [str(skill).strip() for skill in skills if str(skill).strip()][:max_skills]
        return result

    async def detect_gaps(self, cv_doc: Dict[str, Any], job_description: Optional[str]) -> Dict[str, Any]:
        target = cv_doc.get("target", {}) if isinstance(cv_doc.get("target"), dict) else {}
        work_experience = normalize_section_array(cv_doc.get("work_experience"))
        projects = normalize_section_array(cv_doc.get("projects"))
        skills = cv_doc.get("skills", {}) if isinstance(cv_doc.get("skills"), dict) else {}

        gaps: List[str] = []
        if not target.get("summary"):
            gaps.append("Summary section is missing")
        if not work_experience:
            gaps.append("Work experience section is empty")
        if not projects:
            gaps.append("Projects section is empty")
        if not skills.get("skills"):
            gaps.append("Skills section is empty")

        fallback = {
            "gaps": gaps,
            "recommendations": [
                "Add quantifiable results to experience bullets",
                "Align skill keywords with target role",
            ],
            "job_description_used": bool(job_description),
        }

        system = (
            "Analyze CV completeness and identify gaps. Return strict JSON with keys gaps and recommendations."
        )
        user = f"CV: {self._safe_json(cv_doc, 7000)}\nJob description: {job_description or ''}"

        result = await self._run_json_prompt(system, user, fallback)
        if not isinstance(result.get("gaps"), list):
            result["gaps"] = fallback["gaps"]
        if not isinstance(result.get("recommendations"), list):
            result["recommendations"] = fallback["recommendations"]
        result["job_description_used"] = bool(job_description)
        return result

    async def review(self, cv_doc: Dict[str, Any], job_description: Optional[str]) -> Dict[str, Any]:
        experiences = normalize_section_array(cv_doc.get("work_experience"))
        skills = cv_doc.get("skills", {}) if isinstance(cv_doc.get("skills"), dict) else {}

        strengths: List[str] = []
        weaknesses: List[str] = []

        if experiences:
            strengths.append("Work experience is present")
        else:
            weaknesses.append("Work experience is missing")

        if skills.get("skills"):
            strengths.append("Skills section is present")
        else:
            weaknesses.append("Skills section is sparse")

        score = 60 + min(20, len(strengths) * 10) - min(20, len(weaknesses) * 8)
        score = max(0, min(100, score))

        fallback = {
            "score": score,
            "strengths": strengths,
            "weaknesses": weaknesses,
            "next_steps": [
                "Refine summary and role alignment",
                "Add measurable outcomes for achievements",
            ],
        }

        system = (
            "Review the structured CV and return strict JSON with keys score, strengths, weaknesses, next_steps. "
            "Score must be between 0 and 100."
        )
        user = f"CV: {self._safe_json(cv_doc, 7000)}\nJob description: {job_description or ''}"

        result = await self._run_json_prompt(system, user, fallback)
        try:
            result["score"] = max(0, min(100, int(result.get("score", score))))
        except Exception:
            result["score"] = score

        if not isinstance(result.get("strengths"), list):
            result["strengths"] = strengths
        if not isinstance(result.get("weaknesses"), list):
            result["weaknesses"] = weaknesses
        if not isinstance(result.get("next_steps"), list):
            result["next_steps"] = fallback["next_steps"]
        return result

    async def target_role(self, cv_doc: Dict[str, Any], desired_role: Optional[str], job_description: Optional[str]) -> Dict[str, Any]:
        role_candidates: List[str] = []
        for item in normalize_section_array(cv_doc.get("work_experience")):
            role = item.get("role")
            if role:
                role_candidates.append(role)

        fallback_target = desired_role or (role_candidates[0] if role_candidates else "Software Engineer")
        fallback = {
            "recommended_target_role": fallback_target,
            "reasoning": [
                "Selected based on existing experience roles",
                "Can be refined using the provided job description",
            ],
        }

        system = (
            "Recommend a target role from CV evidence. Return strict JSON with keys recommended_target_role and reasoning."
        )
        user = (
            f"Desired role: {desired_role or ''}\n"
            f"Experience roles: {', '.join(role_candidates)}\n"
            f"Job description: {job_description or ''}"
        )

        result = await self._run_json_prompt(system, user, fallback)
        if not result.get("recommended_target_role"):
            result["recommended_target_role"] = fallback_target
        if not isinstance(result.get("reasoning"), list):
            result["reasoning"] = fallback["reasoning"]
        return result

    def _extract_section_context(self, cv_doc: Dict[str, Any], section_id: Optional[str]) -> Dict[str, Any]:
        if not section_id:
            return {}

        for key in ("work_experience", "education", "projects", "certifications", "additional_sections"):
            for item in normalize_section_array(cv_doc.get(key)):
                if item.get("id") == section_id:
                    return {"section_name": key, "item": item}
        return {}

    def _infer_education_subjects(self, item: Dict[str, Any], extra_context: Dict[str, Any], max_items: int) -> List[str]:
        source = " ".join(
            str(value or "")
            for value in [
                item.get("degree"),
                item.get("field"),
                item.get("institution"),
                extra_context.get("degree"),
                extra_context.get("field"),
                extra_context.get("institution"),
            ]
        ).lower()

        banks = [
            (("data science", "data analytics", "analytics"), [
                "Machine Learning",
                "Statistical Analysis",
                "Data Mining",
                "Data Visualization",
                "Big Data Analytics",
            ]),
            (("computer science", "software", "computing"), [
                "Data Structures and Algorithms",
                "Database Systems",
                "Software Engineering",
                "Computer Networks",
                "Operating Systems",
            ]),
            (("business", "management", "mba"), [
                "Strategic Management",
                "Business Analytics",
                "Project Management",
                "Organizational Behaviour",
                "Operations Management",
            ]),
            (("finance", "accounting", "economics"), [
                "Financial Reporting",
                "Corporate Finance",
                "Management Accounting",
                "Investment Analysis",
                "Economic Policy",
            ]),
            (("marketing",), [
                "Consumer Behaviour",
                "Digital Marketing",
                "Brand Management",
                "Marketing Analytics",
                "Market Research",
            ]),
            (("nursing", "health", "healthcare", "medical"), [
                "Patient Care",
                "Clinical Practice",
                "Health Assessment",
                "Public Health",
                "Evidence-Based Practice",
            ]),
            (("education", "teaching"), [
                "Curriculum Design",
                "Educational Psychology",
                "Classroom Management",
                "Assessment and Evaluation",
                "Inclusive Education",
            ]),
        ]

        for keywords, suggestions in banks:
            if any(keyword in source for keyword in keywords):
                return suggestions[:max_items]

        return [
            "Research Methods",
            "Critical Analysis",
            "Applied Coursework",
            "Professional Practice",
            "Subject-Specific Electives",
        ][:max_items]

    def _infer_experience_bullets(self, item: Dict[str, Any], extra_context: Dict[str, Any], max_items: int) -> List[str]:
        role = str(item.get("role") or extra_context.get("role") or "the role").strip()
        company = str(item.get("company") or extra_context.get("company") or "the organization").strip()
        technologies = item.get("technologies") or extra_context.get("technologies") or []
        if isinstance(technologies, str):
            technologies = [tech.strip() for tech in technologies.split(",") if tech.strip()]
        tech_text = ", ".join([str(tech).strip() for tech in technologies if str(tech).strip()][:4])

        bullets = [
            f"Supported delivery of key responsibilities as {role} at {company}.",
            f"Collaborated with cross-functional stakeholders to improve workflow and execution quality.",
            f"Contributed to day-to-day operations, problem solving, and task ownership within the team.",
        ]
        if tech_text:
            bullets.insert(1, f"Used {tech_text} to build, improve, or support core workstreams.")
        return bullets[:max_items]

    def _cv_mode(self, cv_doc: Dict[str, Any], extra_context: Optional[Dict[str, Any]] = None) -> str:
        extra = extra_context or {}
        preferences = cv_doc.get("preferences") if isinstance(cv_doc.get("preferences"), dict) else {}
        mode = extra.get("cv_mode") or preferences.get("cv_mode") or "tech"
        return "general" if str(mode).lower() == "general" else "tech"

    def _infer_technologies(self, cv_doc: Dict[str, Any], section_context: Dict[str, Any], job_description: Optional[str], max_items: int) -> List[str]:
        item = section_context.get("item") or {}
        extra = section_context.get("extra_context") or {}
        if self._cv_mode(cv_doc, extra) == "general":
            return []
        parts: List[str] = []
        parts.extend(item.get("technologies") or [])
        parts.extend(extra.get("technologies") or [])
        parts.extend(item.get("bullets") or [])
        parts.extend(extra.get("bullets") or [])
        parts.extend([
            item.get("role") or "",
            item.get("company") or "",
            extra.get("role") or "",
            extra.get("company") or "",
            job_description or "",
        ])
        source_text = "\n".join([str(part) for part in parts if part]).lower()

        role_banks = [
            (("data analyst", "business analyst", "reporting analyst"), [
                "Excel",
                "SQL",
                "Power BI",
                "Tableau",
                "Python",
                "Pandas",
            ]),
            (("data scientist", "machine learning", "ai engineer"), [
                "Python",
                "Pandas",
                "NumPy",
                "scikit-learn",
                "TensorFlow",
                "Jupyter",
            ]),
            (("backend", "api", "server"), [
                "Python",
                "FastAPI",
                "Django",
                "PostgreSQL",
                "Docker",
                "REST APIs",
            ]),
            (("frontend", "ui", "web developer"), [
                "React",
                "TypeScript",
                "JavaScript",
                "HTML",
                "CSS",
                "Next.js",
            ]),
            (("full-stack", "full stack"), [
                "React",
                "TypeScript",
                "Python",
                "FastAPI",
                "PostgreSQL",
                "Docker",
            ]),
            (("project manager", "operations manager"), [
                "Jira",
                "Confluence",
                "Excel",
                "Trello",
                "Asana",
                "Microsoft Project",
            ]),
            (("marketing", "digital marketing"), [
                "Google Analytics",
                "Google Ads",
                "Meta Ads Manager",
                "SEMrush",
                "Canva",
                "Mailchimp",
            ]),
            (("accountant", "finance", "financial analyst"), [
                "Excel",
                "Power BI",
                "SAP",
                "QuickBooks",
                "SQL",
                "ERP Systems",
            ]),
        ]

        for keywords, suggestions in role_banks:
            if any(keyword in source_text for keyword in keywords):
                return suggestions[:max_items]

        skills = suggest_skills(source_text, job_description)
        cleaned = [skill for skill in skills if len(skill) <= 30][:max_items]
        return cleaned or ["Excel", "SQL", "Power BI", "Python"][:max_items]

    def _infer_skills(self, cv_doc: Dict[str, Any], job_description: Optional[str], max_items: int) -> List[str]:
        experiences = normalize_section_array(cv_doc.get("work_experience"))
        education = normalize_section_array(cv_doc.get("education"))
        projects = normalize_section_array(cv_doc.get("projects"))
        parts: List[str] = []
        for exp in experiences:
            parts.append(exp.get("role") or "")
            parts.extend(exp.get("bullets") or [])
            parts.extend(exp.get("technologies") or [])
        for edu in education:
            parts.append(edu.get("degree") or "")
            parts.append(edu.get("field") or "")
            parts.extend((edu.get("details") or "").splitlines())
        for project in projects:
            parts.append(project.get("name") or "")
            parts.append(project.get("role") or "")
            parts.append(project.get("description") or "")
            parts.extend(project.get("technologies") or [])

        source_text = "\n".join([str(part) for part in parts if str(part).strip()]).lower()
        if self._cv_mode(cv_doc) == "general":
            general_banks = [
                (("data analyst", "analytics", "data science"), [
                    "Data Analysis",
                    "Reporting",
                    "Research",
                    "Excel",
                    "Data Visualization",
                    "Problem Solving",
                ]),
                (("project manager", "operations"), [
                    "Project Management",
                    "Stakeholder Management",
                    "Process Improvement",
                    "Reporting",
                    "Planning",
                    "Team Coordination",
                ]),
                (("marketing", "sales", "customer"), [
                    "Customer Communication",
                    "Campaign Management",
                    "Client Relationship Management",
                    "Reporting",
                    "Presentation Skills",
                    "Market Research",
                ]),
                (("finance", "accounting", "financial"), [
                    "Financial Analysis",
                    "Budgeting",
                    "Forecasting",
                    "Reporting",
                    "Spreadsheet Analysis",
                    "Attention to Detail",
                ]),
            ]
            for keywords, suggestions in general_banks:
                if any(keyword in source_text for keyword in keywords):
                    return suggestions[:max_items]
            inferred = suggest_skills(source_text, job_description)[:max_items]
            return inferred or ["Communication", "Reporting", "Problem Solving", "Research"][:max_items]

        skill_banks = [
            (("data analyst", "analytics", "data science", "machine learning"), [
                "SQL",
                "Python",
                "Pandas",
                "Excel",
                "Power BI",
                "Tableau",
                "Data Analysis",
                "Data Visualization",
            ]),
            (("backend", "api", "fastapi", "django"), [
                "Python",
                "FastAPI",
                "Django",
                "REST APIs",
                "PostgreSQL",
                "Docker",
                "Authentication",
                "API Integration",
            ]),
            (("frontend", "react", "next.js", "ui"), [
                "React",
                "TypeScript",
                "JavaScript",
                "HTML",
                "CSS",
                "Responsive Design",
                "UI Development",
                "Frontend Testing",
            ]),
            (("full-stack", "full stack"), [
                "React",
                "TypeScript",
                "Python",
                "FastAPI",
                "PostgreSQL",
                "Docker",
                "REST APIs",
                "System Design",
            ]),
            (("marketing", "digital marketing"), [
                "Google Analytics",
                "SEO",
                "Content Strategy",
                "Campaign Management",
                "Social Media Marketing",
                "Email Marketing",
            ]),
            (("finance", "accounting", "financial"), [
                "Financial Analysis",
                "Excel",
                "Budgeting",
                "Forecasting",
                "Power BI",
                "Reporting",
            ]),
            (("project manager", "operations"), [
                "Project Management",
                "Stakeholder Management",
                "Process Improvement",
                "Jira",
                "Agile",
                "Reporting",
            ]),
        ]

        for keywords, suggestions in skill_banks:
            if any(keyword in source_text for keyword in keywords):
                return suggestions[:max_items]

        inferred = suggest_skills(source_text, job_description)[:max_items]
        return inferred or ["Excel", "Reporting", "Research", "Documentation"][:max_items]

    def _infer_summary(self, cv_doc: Dict[str, Any], tone: Optional[str]) -> str:
        target = cv_doc.get("target", {}) if isinstance(cv_doc.get("target"), dict) else {}
        experiences = normalize_section_array(cv_doc.get("work_experience"))
        education = normalize_section_array(cv_doc.get("education"))
        skills = cv_doc.get("skills", {}) if isinstance(cv_doc.get("skills"), dict) else {}

        target_role = str(target.get("target_role") or "").strip()
        target_industry = str(target.get("target_industry") or "").strip()
        role_names = [str(item.get("role") or "").strip() for item in experiences if str(item.get("role") or "").strip()]
        degree_names = [
            " ".join([str(item.get("degree") or "").strip(), str(item.get("field") or "").strip()]).strip()
            for item in education
            if str(item.get("degree") or "").strip() or str(item.get("field") or "").strip()
        ]
        top_skills = [str(skill).strip() for skill in (skills.get("skills") or []) if str(skill).strip()][:4]

        role_focus = target_role or (role_names[0] if role_names else "professional roles")
        industry_text = f" in {target_industry}" if target_industry else ""
        degree_text = degree_names[0] if degree_names else ""
        skills_text = ", ".join(top_skills)
        experience_count = len(experiences)
        tone_value = (tone or "formal").lower()

        if tone_value == "confident":
            summary = f"Results-driven candidate targeting {role_focus}{industry_text} with hands-on experience across {experience_count or 'multiple'} roles."
            if degree_text:
                summary += f" Academic background includes {degree_text}."
            if skills_text:
                summary += f" Brings strengths in {skills_text}."
            return summary

        if tone_value == "concise":
            parts = [f"Candidate targeting {role_focus}{industry_text}."]
            if degree_text:
                parts.append(f"Background in {degree_text}.")
            if skills_text:
                parts.append(f"Skills: {skills_text}.")
            return " ".join(parts)

        summary = f"Candidate targeting {role_focus}{industry_text} with experience spanning {experience_count or 'multiple'} professional roles."
        if degree_text:
            summary += f" Educational background includes {degree_text}."
        if skills_text:
            summary += f" Core strengths include {skills_text}."
        return summary

    def _fallback_generic_suggestion(
        self,
        cv_doc: Dict[str, Any],
        suggestion_type: str,
        job_description: Optional[str],
        max_items: int,
        section_context: Dict[str, Any],
        tone: Optional[str] = None,
    ) -> Dict[str, Any]:
        target = cv_doc.get("target", {}) if isinstance(cv_doc.get("target"), dict) else {}
        experiences = normalize_section_array(cv_doc.get("work_experience"))
        education = normalize_section_array(cv_doc.get("education"))
        projects = normalize_section_array(cv_doc.get("projects"))
        skills = cv_doc.get("skills", {}) if isinstance(cv_doc.get("skills"), dict) else {}

        if suggestion_type == "skills":
            items = self._infer_skills(cv_doc, job_description, max_items)
            return {
                "suggestion_type": suggestion_type,
                "content": "\n".join(items),
                "items": items,
                "metadata": {"source": "fallback"},
            }

        if suggestion_type == "technologies":
            items = self._infer_technologies(cv_doc, section_context, job_description, max_items)
            return {
                "suggestion_type": suggestion_type,
                "content": ", ".join(items),
                "items": items,
                "metadata": {"source": "fallback", "section_id": (section_context.get("item") or {}).get("id")},
            }

        if suggestion_type == "experience_bullets":
            item = section_context.get("item") or {}
            extra_context = section_context.get("extra_context") or {}
            existing_lines = [line.strip() for line in item.get("bullets") or [] if str(line).strip()]
            items = existing_lines[:max_items] or self._infer_experience_bullets(item, extra_context, max_items)
            return {
                "suggestion_type": suggestion_type,
                "content": "\n".join(items),
                "items": items,
                "metadata": {"source": "fallback", "section_id": item.get("id")},
            }

        if suggestion_type in {"education_bullets", "education_details"}:
            item = section_context.get("item") or {}
            extra_context = section_context.get("extra_context") or {}
            existing_lines = [line.strip() for line in str(item.get("details") or "").splitlines() if line.strip()]
            items = existing_lines[:max_items] or self._infer_education_subjects(item, extra_context, max_items)
            return {
                "suggestion_type": suggestion_type,
                "content": "\n".join(items),
                "items": items,
                "metadata": {"source": "fallback", "section_id": item.get("id")},
            }

        if suggestion_type == "summary":
            summary = self._infer_summary(cv_doc, tone)
            return {
                "suggestion_type": suggestion_type,
                "content": summary,
                "items": [],
                "metadata": {"source": "fallback"},
            }

        note = target.get("summary") or "Suggestion unavailable without AI; provide Groq API key for richer output."
        return {
            "suggestion_type": suggestion_type,
            "content": note,
            "items": [],
            "metadata": {"source": "fallback"},
        }

    async def generate_dynamic_suggestion(
        self,
        cv_doc: Dict[str, Any],
        suggestion_type: str,
        prompt: str,
        context: Optional[Dict[str, Any]] = None,
        job_description: Optional[str] = None,
        tone: Optional[str] = None,
        max_items: int = 5,
        section_id: Optional[str] = None,
    ) -> Dict[str, Any]:
        context = context or {}
        section_context = self._extract_section_context(cv_doc, section_id)
        if context:
            section_context["extra_context"] = context
        fallback = self._fallback_generic_suggestion(cv_doc, suggestion_type, job_description, max_items, section_context, tone)

        if not self._settings.groq_api_key:
            return fallback

        system = (
            "You are CVOPTIMIZER's suggestion assistant. "
            "Use only the provided CV evidence, selected section data, and the user's prompt. "
            "Do not invent companies, dates, degrees, projects, skills, or achievements not supported by the input. "
            "Return strict JSON with keys: suggestion_type, content, items, metadata. "
            "content must be a string. items must be an array of strings. "
            "If the user requests bullets, each item must be a single bullet line without a bullet symbol prefix. "
            "If the suggestion_type is summary, content should be the full summary text."
        )

        if suggestion_type == "education_details":
            system += (
                " For education_details, generate likely subjects, modules, or academic focus areas relevant to the stated degree and field. "
                "Do not repeat the institution name, degree title, grade, or dates as bullet items."
            )
        if suggestion_type == "experience_bullets":
            system += (
                " For experience_bullets, generate concise CV bullet points describing responsibilities, impact, tools, and collaboration. "
                "Do not invent metrics or achievements. Use only facts supported by the provided role, company, technologies, and existing notes."
            )
        if suggestion_type == "summary":
            system += (
                " For summary, write a polished professional profile summary in natural CV language, not a placeholder template. "
                "Keep it to 2-4 sentences. Focus on role alignment, relevant experience, domain strength, and strongest skills. "
                "Do not start with phrases like 'Candidate targeting', 'Experienced professional with background in', "
                "'experience spanning', or 'core strengths include'. "
                "Avoid listing every skill mechanically. Blend the strengths into readable prose. "
                "Do not mention exact counts of roles or years unless clearly supported by the input. "
                "Do not sound generic, robotic, or repetitive."
            )
        if suggestion_type == "technologies":
            system += (
                " For technologies, return short tool, platform, language, framework, or system names relevant to the provided role and work context. "
                "Do not return soft skills. Keep each item concise and ATS-friendly."
            )
        if self._cv_mode(cv_doc, context) == "general":
            system += (
                " The CV mode is general. Avoid software-engineering bias. "
                "Prefer domain, business, operational, analytical, administrative, or role-relevant skills over developer frameworks and programming tools unless the evidence clearly supports them."
            )

        user = (
            f"Suggestion type: {suggestion_type}\n"
            f"Frontend prompt: {prompt}\n"
            f"Tone: {tone or ''}\n"
            f"Max items: {max_items}\n"
            f"Job description: {job_description or ''}\n"
            f"Selected section context: {self._safe_json(section_context, 4000)}\n"
            f"Frontend extra context: {self._safe_json(context, 4000)}\n"
            f"Structured CV: {self._safe_json(cv_doc, 12000)}"
        )

        if suggestion_type == "summary":
            user += (
                "\nSummary requirements: write a strong final CV summary that sounds human and role-specific. "
                "Prioritize the candidate's most relevant experience, education signal, and best-matching skills for the target role. "
                "Use direct professional language suitable for the top section of a CV."
            )

        result = await self._run_json_prompt(system, user, fallback, max_tokens=1000)
        items = result.get("items")
        if not isinstance(items, list):
            items = fallback["items"]
        clean_items = [str(item).strip().lstrip("-• ").strip() for item in items if str(item).strip()]
        result["items"] = clean_items[:max_items]

        content = result.get("content")
        if not isinstance(content, str) or not content.strip():
            if result["items"]:
                content = "\n".join(result["items"])
            else:
                content = fallback["content"]
        result["content"] = content.strip()
        result["suggestion_type"] = suggestion_type
        metadata = result.get("metadata")
        result["metadata"] = metadata if isinstance(metadata, dict) else {}
        if section_id:
            result["metadata"].setdefault("section_id", section_id)
        return result
