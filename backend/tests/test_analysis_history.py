import importlib
from unittest import TestCase
from unittest.mock import MagicMock, patch

from app.schemas.cv_analysis_schema import AnalyzeJobFitRequest


class AnalysisHistoryTests(TestCase):
    def setUp(self):
        # Route modules instantiate repositories; keep tests completely off production.
        with patch("app.core.firebase.get_firestore"):
            self.routes = importlib.import_module("app.api.routes_cv")
        for name in ["premium_access_service", "feature_pricing_service", "normalize_cv_input",
                     "extract_job_requirements", "analyze_job_fit", "history_repo"]:
            patcher = patch.object(self.routes, name)
            mock = patcher.start()
            self.addCleanup(patcher.stop)
            setattr(self, name, mock)
        self.feature_pricing_service.get_settings.return_value.optimize_analysis_cost = 0
        self.analyze_job_fit.return_value = {"score": 80}
        self.req = AnalyzeJobFitRequest(raw_cv_text="Example CV", job_description="Example job")

    def test_ats_analysis_does_not_reset_optimizer_history(self):
        result = self.routes._run_job_fit_analysis(self.req, MagicMock(), {"uid": "user"}, "atsChecker")
        self.assertEqual(result, {"score": 80})
        self.history_repo.upsert.assert_not_called()

    def test_optimizer_analysis_still_persists_fresh_history(self):
        self.routes._run_job_fit_analysis(self.req, MagicMock(), {"uid": "user"}, "cvOptimizer")
        self.history_repo.upsert.assert_called_once()
        payload = self.history_repo.upsert.call_args.args[1]
        self.assertEqual(payload["analysis_result"], {"score": 80})
        self.assertEqual(payload["accepted_rewrite_ids"], [])
