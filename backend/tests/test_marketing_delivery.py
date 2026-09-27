from types import SimpleNamespace
from unittest import TestCase
from unittest.mock import patch

from app.services.marketing_delivery import send_message, DeliveryRetry, DeliveryRejected


class DeliveryTests(TestCase):
    def send(self):
        return send_message('stable-key', 'user@example.com', 'CV tips', '<text>',
                            'https://cvoptimizer.com', 'Visit',
                            'https://cvoptimizer.com/email/unsubscribe#token=secret',
                            'https://cvoptimizer.com/api/marketing/one-click/secret')

    @patch('app.services.marketing_delivery.get_settings', return_value=SimpleNamespace(marketing_from_email='support@cvoptimizer.com', marketing_brevo_api_key='fake'))
    @patch('app.services.marketing_delivery.httpx.post')
    def test_headers_escaping_and_idempotency(self, post, _settings):
        post.return_value.status_code = 201
        self.send()
        payload = post.call_args.kwargs['json']
        self.assertEqual(payload['headers']['idempotencyKey'], 'stable-key')
        self.assertEqual(payload['headers']['List-Unsubscribe-Post'], 'List-Unsubscribe=One-Click')
        self.assertIn('&lt;text&gt;', payload['htmlContent'])
        self.assertIn('Unsubscribe:', payload['textContent'])

    @patch('app.services.marketing_delivery.get_settings', return_value=SimpleNamespace(marketing_from_email='support@cvoptimizer.com', marketing_brevo_api_key='fake'))
    @patch('app.services.marketing_delivery.httpx.post')
    def test_retry_duplicate_and_rejection(self, post, _settings):
        post.return_value.status_code = 503
        post.return_value.json.return_value = {}
        with self.assertRaises(DeliveryRetry):
            self.send()
        post.return_value.status_code = 400
        post.return_value.json.return_value = {'code': 'duplicate_parameter', 'message': 'idempotency key already processed'}
        self.send()
        post.return_value.status_code = 401
        post.return_value.json.return_value = {}
        with self.assertRaises(DeliveryRejected):
            self.send()
