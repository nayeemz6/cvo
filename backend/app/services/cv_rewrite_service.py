from __future__ import annotations

import json
import re
from datetime import datetime, timezone
from typing import Any, Dict, List, Optional
from uuid import uuid4

from groq import Groq

from app.core.config import get_settings
from app.schemas.cv_analysis_schema import EvidenceRef, MatchReport, NormalizedCV, SectionSuggestion, SuggestionSafeModeLabel
from app.schemas.cv_rewrite_schema import (
    RewriteConfidence,
    RewriteOptions,
    RewriteResult,
    RewriteSectionsRequest,
    RewriteSectionsResponse,
    RewriteStatus,
    RewriteTarget,
)
from app.services.cv_analysis_common import unique_preserve
from app.services.rewrite_guardrails import build_rewrite_messages


class CVRewriteService:
    def __init__(self) -> None:
        self._settings = get_settings()

    def _client(self) -> Groq:
        return Groq(api_key=self._settings.groq_api_key)

    def available(self) -> bool:
        return bool(self._settings.groq_api_key)

    async def rewrite_sections(self, req: RewriteSectionsRequest) -> RewriteSectionsResponse:
        selected_targets = self._resolve_targets(req.section_suggestions, req.selected_suggestion_ids, req.selected_targets)
        rewrites: list[RewriteResult] = []
        warnings: list[str] = []

        for target in selected_targets:
            rewrite, warning = await self._rewrite_target(
                normalized_cv=req.normalized_cv,
                match_report=req.match_report,
                suggestions=req.section_suggestions,
                target=target,
                options=req.options,
            )
            rewrites.append(rewrite)
            if warning:
                warnings.append(warning)

        return RewriteSectionsResponse(
            rewrites=rewrites,
            warnings=unique_preserve(warnings),
            metadata={
                "version": "phase2",
                "generated_at": datetime.now(timezone.utc),
                "warnings": unique_preserve(warnings),
            },
        )

    def _resolve_targets(
        self,
        suggestions: list[SectionSuggestion],
        selected_suggestion_ids: list[str],
        selected_targets: list[RewriteTarget],
    ) -> list[RewriteTarget]:
        by_id = {item.suggestion_id: item for item in suggestions}
        resolved = list(selected_targets)
        for suggestion_id in selected_suggestion_ids:
            suggestion = by_id.get(suggestion_id)
            if not suggestion:
                continue
            resolved.append(
                RewriteTarget(
                    section=suggestion.section,
                    target_item_id=suggestion.target_item_id,
                    target_bullet_index=suggestion.evidence_refs[0].bullet_index if suggestion.evidence_refs else None,
                    suggestion_id=suggestion.suggestion_id,
                )
            )
        deduped: dict[tuple, RewriteTarget] = {}
        for item in resolved:
            key = (item.section, item.target_item_id, item.target_bullet_index, item.suggestion_id)
            deduped[key] = item
        return list(deduped.values())

    async def _rewrite_target(
        self,
        *,
        normalized_cv: NormalizedCV,
        match_report: MatchReport,
        suggestions: list[SectionSuggestion],
        target: RewriteTarget,
        options: RewriteOptions,
    ) -> tuple[RewriteResult, Optional[str]]:
        suggestion = next((item for item in suggestions if item.suggestion_id == target.suggestion_id), None)
        safe_mode = suggestion.safe_mode_label if suggestion else SuggestionSafeModeLabel.rewrite_existing_evidence
        related_requirements = suggestion.related_job_requirements if suggestion else []
        evidence_refs = list(suggestion.evidence_refs) if suggestion else self._default_evidence_refs(target)
        original = self._resolve_original_text(normalized_cv, target)
        evidence_snippets = [self._resolve_evidence_text(normalized_cv, ref) for ref in evidence_refs]
        evidence_snippets = [item for item in evidence_snippets if item]

        if safe_mode == SuggestionSafeModeLabel.missing_requirement_not_supported:
            return self._unsupported_result(target, original, safe_mode, evidence_refs, related_requirements, "The selected suggestion is explicitly unsupported by CV evidence."), None

        if suggestion and suggestion.suggestion_type == "add_metrics_prompt":
            return self._needs_input_result(
                target=target,
                original=original,
                safe_mode=safe_mode,
                evidence_refs=evidence_refs,
                related_requirements=related_requirements,
                explanation="The evidence is too thin for a grounded stronger rewrite without adding real metrics or scope.",
                prompt="Add a measurable result, scope, or outcome for this item if available.",
            ), None

        if not original:
            return self._unsupported_result(target, original, safe_mode, evidence_refs, related_requirements, "No original content was found for the selected target."), None

        if not evidence_snippets and options.strict_grounding:
            return self._needs_input_result(
                target=target,
                original=original,
                safe_mode=safe_mode,
                evidence_refs=evidence_refs,
                related_requirements=related_requirements,
                explanation="No grounded evidence snippets were available for a safe rewrite.",
                prompt="Review this section and confirm the evidence that should support the rewrite.",
            ), "Rewrite target had no evidence snippets; returned needs_user_input."

        if not self.available():
            return self._fallback_rewrite(target, original, safe_mode, evidence_refs, related_requirements), "Groq API unavailable; used deterministic rewrite fallback."

        ai_result = await self._call_ai(
            target=target,
            original=original,
            safe_mode=safe_mode,
            evidence_refs=evidence_refs,
            evidence_snippets=evidence_snippets,
            related_requirements=related_requirements,
            options=options,
        )
        if ai_result is None:
            fallback, warning = self._fallback_rewrite(target, original, safe_mode, evidence_refs, related_requirements)
            return fallback, warning

        return RewriteResult(
            rewrite_id=f"rw_{uuid4().hex[:10]}",
            suggestion_id=target.suggestion_id,
            section=target.section,
            target_item_id=target.target_item_id,
            target_bullet_index=target.target_bullet_index,
            original=original,
            rewritten=ai_result.get("rewritten"),
            explanation=ai_result.get("explanation") or ai_result.get("reason") or "Grounded rewrite generated.",
            safe_mode_label=safe_mode,
            grounding_evidence=evidence_refs,
            related_job_requirements=related_requirements,
            status=RewriteStatus(ai_result["status"]),
            confidence=RewriteConfidence(ai_result.get("confidence", "medium")),
            needs_user_input_prompt=ai_result.get("needs_user_input_prompt"),
        ), None

    async def _call_ai(
        self,
        *,
        target: RewriteTarget,
        original: str,
        safe_mode: SuggestionSafeModeLabel,
        evidence_refs: list[EvidenceRef],
        evidence_snippets: list[str],
        related_requirements: list[str],
        options: RewriteOptions,
    ) -> Optional[Dict[str, Any]]:
        payload = {
            "section": target.section,
            "target_item_id": target.target_item_id,
            "target_bullet_index": target.target_bullet_index,
            "suggestion_id": target.suggestion_id,
            "original": original,
            "safe_mode_label": safe_mode.value,
            "grounding_evidence_refs": [ref.model_dump() for ref in evidence_refs],
        }
        messages = build_rewrite_messages(
            target=payload,
            evidence_snippets=evidence_snippets,
            related_requirements=related_requirements,
            options=options,
        )
        try:
            completion = self._client().chat.completions.create(
                model=self._settings.groq_model,
                messages=messages,
                temperature=0.15,
                max_completion_tokens=900,
                top_p=1,
                stream=False,
            )
            content = completion.choices[0].message.content
            parsed = self._parse_json_content(content)
            if not parsed or parsed.get("status") not in {"success", "unsupported", "needs_user_input"}:
                return None
            if parsed["status"] == "success" and not parsed.get("rewritten"):
                return None
            return parsed
        except Exception:
            return None

    def _parse_json_content(self, content: Any) -> Optional[Dict[str, Any]]:
        if not isinstance(content, str):
            return None
        raw = content.strip()
        candidates = [raw]
        if raw.startswith("```"):
            candidates.append(re.sub(r"^```(?:json)?\s*|\s*```$", "", raw, flags=re.I | re.S).strip())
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

    def _fallback_rewrite(
        self,
        target: RewriteTarget,
        original: str,
        safe_mode: SuggestionSafeModeLabel,
        evidence_refs: list[EvidenceRef],
        related_requirements: list[str],
    ) -> tuple[RewriteResult, str]:
        if target.section == "professional_summary":
            rewritten = self._rewrite_summary_fallback(original, related_requirements)
            status = RewriteStatus.success
            explanation = "Created a grounded summary rewrite using existing CV language and related job requirements."
            confidence = RewriteConfidence.medium
            prompt = None
        elif target.section == "skills":
            rewritten = self._rewrite_skills_fallback(original, related_requirements)
            status = RewriteStatus.success
            explanation = "Reordered supported skills to surface the most relevant matching terms first."
            confidence = RewriteConfidence.medium
            prompt = None
        else:
            rewritten = None
            status = RewriteStatus.needs_user_input
            explanation = "A safe deterministic rewrite was not possible for this target without stronger evidence."
            confidence = RewriteConfidence.low
            prompt = "Review the original wording and add more scope, tools, or measurable outcomes if available."

        return RewriteResult(
            rewrite_id=f"rw_{uuid4().hex[:10]}",
            suggestion_id=target.suggestion_id,
            section=target.section,
            target_item_id=target.target_item_id,
            target_bullet_index=target.target_bullet_index,
            original=original,
            rewritten=rewritten,
            explanation=explanation,
            safe_mode_label=safe_mode,
            grounding_evidence=evidence_refs,
            related_job_requirements=related_requirements,
            status=status,
            confidence=confidence,
            needs_user_input_prompt=prompt,
        ), "Groq rewrite unavailable or invalid; used deterministic fallback."

    def _rewrite_summary_fallback(self, original: str, related_requirements: list[str]) -> str:
        text = original.strip().rstrip(".")
        if related_requirements:
            top = ", ".join(unique_preserve(related_requirements)[:3])
            return f"{text}. Strongly aligned to roles emphasizing {top}."
        return text + "."

    def _rewrite_skills_fallback(self, original: str, related_requirements: list[str]) -> str:
        current = [item.strip() for item in re.split(r",|\n", original) if item.strip()]
        if not current:
            return original
        ranked = sorted(
            current,
            key=lambda item: (
                0 if any(req.casefold() in item.casefold() or item.casefold() in req.casefold() for req in related_requirements) else 1,
                item.casefold(),
            ),
        )
        return ", ".join(unique_preserve(ranked))

    def _unsupported_result(
        self,
        target: RewriteTarget,
        original: Optional[str],
        safe_mode: SuggestionSafeModeLabel,
        evidence_refs: list[EvidenceRef],
        related_requirements: list[str],
        reason: str,
    ) -> RewriteResult:
        return RewriteResult(
            rewrite_id=f"rw_{uuid4().hex[:10]}",
            suggestion_id=target.suggestion_id,
            section=target.section,
            target_item_id=target.target_item_id,
            target_bullet_index=target.target_bullet_index,
            original=original,
            rewritten=None,
            explanation=reason,
            safe_mode_label=safe_mode,
            grounding_evidence=evidence_refs,
            related_job_requirements=related_requirements,
            status=RewriteStatus.unsupported,
            confidence=RewriteConfidence.low,
            needs_user_input_prompt=None,
        )

    def _needs_input_result(
        self,
        *,
        target: RewriteTarget,
        original: Optional[str],
        safe_mode: SuggestionSafeModeLabel,
        evidence_refs: list[EvidenceRef],
        related_requirements: list[str],
        explanation: str,
        prompt: str,
    ) -> RewriteResult:
        return RewriteResult(
            rewrite_id=f"rw_{uuid4().hex[:10]}",
            suggestion_id=target.suggestion_id,
            section=target.section,
            target_item_id=target.target_item_id,
            target_bullet_index=target.target_bullet_index,
            original=original,
            rewritten=None,
            explanation=explanation,
            safe_mode_label=safe_mode,
            grounding_evidence=evidence_refs,
            related_job_requirements=related_requirements,
            status=RewriteStatus.needs_user_input,
            confidence=RewriteConfidence.medium,
            needs_user_input_prompt=prompt,
        )

    def _default_evidence_refs(self, target: RewriteTarget) -> list[EvidenceRef]:
        return [EvidenceRef(section=target.section, item_id=target.target_item_id, bullet_index=target.target_bullet_index)]

    def _resolve_original_text(self, normalized_cv: NormalizedCV, target: RewriteTarget) -> Optional[str]:
        if target.section == "professional_summary":
            return normalized_cv.professional_summary
        if target.section == "skills":
            return ", ".join(unique_preserve(
                normalized_cv.skills.technical_skills
                + normalized_cv.skills.tools
                + normalized_cv.skills.frameworks
                + normalized_cv.skills.databases
                + normalized_cv.skills.cloud
                + normalized_cv.skills.soft_skills
            ))
        if target.section == "work_experience":
            item = next((entry for entry in normalized_cv.work_experience if entry.id == target.target_item_id), None)
            if not item:
                return None
            if target.target_bullet_index is not None and 0 <= target.target_bullet_index < len(item.bullets):
                return item.bullets[target.target_bullet_index]
            return " | ".join(filter(None, [item.job_title, item.company, *item.bullets[:2]]))
        if target.section == "projects":
            item = next((entry for entry in normalized_cv.projects if entry.id == target.target_item_id), None)
            if not item:
                return None
            if target.target_bullet_index is not None and 0 <= target.target_bullet_index < len(item.bullets):
                return item.bullets[target.target_bullet_index]
            return item.description or " | ".join(filter(None, [item.name, *item.bullets[:2]]))
        if target.section == "education":
            item = next((entry for entry in normalized_cv.education if entry.id == target.target_item_id), None)
            return " | ".join(filter(None, [item.degree, item.field_of_study, item.institution])) if item else None
        if target.section == "certifications":
            item = next((entry for entry in normalized_cv.certifications if entry.id == target.target_item_id), None)
            return " | ".join(filter(None, [item.name, item.issuer])) if item else None
        return None

    def _resolve_evidence_text(self, normalized_cv: NormalizedCV, ref: EvidenceRef) -> str:
        if ref.section == "professional_summary":
            return normalized_cv.professional_summary or ""
        if ref.section == "skills":
            return ", ".join(unique_preserve(
                normalized_cv.skills.technical_skills
                + normalized_cv.skills.tools
                + normalized_cv.skills.frameworks
                + normalized_cv.skills.databases
                + normalized_cv.skills.cloud
                + normalized_cv.skills.soft_skills
                + normalized_cv.skills.languages
            ))
        if ref.section == "work_experience":
            item = next((entry for entry in normalized_cv.work_experience if entry.id == ref.item_id), None)
            if not item:
                return ""
            if ref.bullet_index is not None and 0 <= ref.bullet_index < len(item.bullets):
                return item.bullets[ref.bullet_index]
            return " | ".join(filter(None, [item.job_title, item.company, *item.bullets[:2]]))
        if ref.section == "projects":
            item = next((entry for entry in normalized_cv.projects if entry.id == ref.item_id), None)
            if not item:
                return ""
            if ref.bullet_index is not None and 0 <= ref.bullet_index < len(item.bullets):
                return item.bullets[ref.bullet_index]
            return item.description or " | ".join(filter(None, [item.name, *item.bullets[:2]]))
        if ref.section == "education":
            item = next((entry for entry in normalized_cv.education if entry.id == ref.item_id), None)
            return " | ".join(filter(None, [item.degree, item.field_of_study, item.institution])) if item else ""
        if ref.section == "certifications":
            item = next((entry for entry in normalized_cv.certifications if entry.id == ref.item_id), None)
            return " | ".join(filter(None, [item.name, item.issuer])) if item else ""
        return ""
