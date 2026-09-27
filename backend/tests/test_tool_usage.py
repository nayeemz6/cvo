from copy import deepcopy
from datetime import datetime, timezone
from unittest import TestCase
from unittest.mock import MagicMock, patch

from fastapi import HTTPException

from app.services.tool_usage_service import ToolUsageService, daily_state


class ToolUsageTests(TestCase):
    def setUp(self):
        self.service = ToolUsageService.__new__(ToolUsageService)
        self.service._db = MagicMock()
        self.service._limit = MagicMock(return_value=3)
        self.data = {}
        self.ref = MagicMock()
        self.ref.get.return_value.to_dict.side_effect = lambda: deepcopy(self.data)
        self.service._ref = MagicMock(return_value=self.ref)
        self.transaction = self.service._db.transaction.return_value
        self.transaction.set.side_effect = self.set_data
        self.transaction.update.side_effect = self.set_data
        self.patch = patch("app.services.tool_usage_service.firestore.transactional", lambda func: func)
        self.patch.start()
        self.addCleanup(self.patch.stop)

    def set_data(self, ref, data, **_kwargs):
        if ref is self.ref:
            self.data.update(deepcopy(data))

    def test_in_flight_requests_reserve_allowance_before_work(self):
        reservations = [self.service.reserve("uid", "cvOptimizer", True) for _ in range(3)]
        with self.assertRaises(HTTPException) as error:
            self.service.reserve("uid", "cvOptimizer", True)
        self.assertEqual(error.exception.status_code, 429)
        for reservation in reservations:
            self.service.finish("uid", "cvOptimizer", reservation, True)
        self.assertEqual(self.data["count"], 3)
        self.assertEqual(self.data["pending"], {})
        self.service.finish("uid", "cvOptimizer", reservations[0], True)
        self.assertEqual(self.data["count"], 3)

    def test_failed_generation_releases_allowance(self):
        with self.assertRaises(ValueError):
            with self.service.use("uid", "coverLetter", True):
                raise ValueError("AI unavailable")
        self.assertEqual(self.data["count"], 0)
        self.assertEqual(self.data["pending"], {})

    def test_unlimited_operations_still_record_success(self):
        self.service._limit.return_value = None
        for _ in range(5):
            with self.service.use("uid", "atsChecker", False):
                pass
        self.assertEqual(self.data["count"], 5)

    def test_expired_reservations_and_yesterday_do_not_block_today(self):
        self.assertEqual(daily_state({"date": "old", "count": 3}, "today", 100), (0, {}))
        self.assertEqual(daily_state({"date": "today", "count": 1, "pending": {"old": 99, "live": 101}}, "today", 100),
                         (1, {"live": 101}))

    def test_status_uses_server_data_not_client_user_mirror(self):
        self.data.update(date=datetime.now(timezone.utc).date().isoformat(), count=2, pending={})
        status = self.service.status("uid", "cvOptimizer")
        self.assertEqual(status["remaining"], 1)
        self.assertFalse(status["reached"])

    def test_request_crossing_midnight_does_not_consume_next_days_allowance(self):
        reservation = self.service.reserve("uid", "cvOptimizer", True)
        self.data.update(date="next-day", count=1)
        self.service.finish("uid", "cvOptimizer", reservation, True)
        self.assertEqual(self.data["count"], 1)
        self.assertEqual(self.data["pending"], {})

    def test_per_tool_flags_and_mobile_limits_are_preserved(self):
        service = ToolUsageService.__new__(ToolUsageService)
        service._db = MagicMock()
        service._access = MagicMock()
        service._access.is_premium.return_value = False
        settings = {"premiumEnabled": True, "cvOptimizerDailyLimitEnabled": True, "freeDailyToolLimit": 3}
        service._db.collection.return_value.document.return_value.get.return_value.to_dict.return_value = settings
        self.assertEqual(service._limit("uid", "cvOptimizer", True), 3)
        self.assertIsNone(service._limit("uid", "cvOptimizer", False))
        self.assertIsNone(service._limit("uid", "coverLetter", True))
        service._access.is_premium.return_value = True
        self.assertIsNone(service._limit("uid", "cvOptimizer", True))
