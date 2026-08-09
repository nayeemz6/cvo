from unittest import TestCase

from fastapi import HTTPException

from app.services.premium_access_service import PremiumAccessService


class _SettingsSnapshot:
    def __init__(self, payload):
        self._payload = payload

    def to_dict(self):
        return self._payload


class _SettingsDocument:
    def __init__(self, payload):
        self._payload = payload

    def get(self):
        return _SettingsSnapshot(self._payload)


class PremiumToolAccessTests(TestCase):
    def _service(self, payload, is_premium=False):
        service = PremiumAccessService.__new__(PremiumAccessService)
        service._premium_settings = _SettingsDocument(payload)
        service.is_premium = lambda _uid: is_premium
        return service

    def test_blocks_selected_tool_for_free_user(self):
        service = self._service({
            "premiumEnabled": True,
            "premiumToolsOnly": True,
            "cvOptimizerPremiumOnly": True,
        })

        with self.assertRaises(HTTPException) as context:
            service.require_tool_access("free-user", "cvOptimizer")

        self.assertEqual(context.exception.status_code, 403)

    def test_allows_tool_specific_free_exception(self):
        service = self._service({
            "premiumEnabled": True,
            "premiumToolsOnly": True,
            "atsCheckerPremiumOnly": False,
        })

        service.require_tool_access("free-user", "atsChecker")

    def test_allows_premium_user_for_selected_tool(self):
        service = self._service({
            "premiumEnabled": True,
            "premiumToolsOnly": True,
            "coverLetterPremiumOnly": True,
        }, is_premium=True)

        service.require_tool_access("pro-user", "coverLetter")
