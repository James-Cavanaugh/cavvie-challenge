import pytest

KEYS = {"VAPID_PUBLIC_KEY": "BPublicKeyForTests", "VAPID_PRIVATE_KEY": "private", "VAPID_SUBJECT": "mailto:admin@example.org"}
SUB = {"endpoint": "https://push.example.org/send/abc123", "keys": {"p256dh": "BNcRdreALRFXTkOOUHK1EtK2wtaz5Ry4YfYCA_0QTpQtUbVlUls0VJXg7A8u-Ts1XbjhazAkj7I99e8QcYP7DkM", "auth": "tBHItJI5svbpez7KI4CCXg"}, "expirationTime": None}


def test_push_off_without_keys(sam):
    status = sam.get("/api/push").get_json()
    assert status == {"enabled": False, "publicKey": None, "devices": 0}
    assert sam.post("/api/push/subscriptions", json=SUB).status_code == 409


@pytest.mark.config(**KEYS)
def test_subscribe_and_receive(app, sam, rosa):
    assert sam.get("/api/push").get_json()["publicKey"] == "BPublicKeyForTests"
    assert sam.post("/api/push/subscriptions", json=SUB).status_code == 201
    assert sam.post("/api/push/subscriptions", json=SUB).status_code == 201  # same device again: no duplicate
    assert sam.get("/api/push").get_json()["devices"] == 1
    post = sam.post("/api/posts", json={"title": "Weigh-in", "data": {"type": "weight", "value": 200}}).get_json()["post"]
    rosa.post(f"/api/posts/{post['id']}/comments", json={"text": "nice one"})
    sent = [s for s in app.extensions.get("webpush_sent", []) if "commented" in s["payload"]["body"]]
    assert sent and sent[0]["payload"]["url"] == f"/post/{post['id']}#comments"
    assert sam.delete("/api/push/subscriptions", json={"endpoint": SUB["endpoint"]}).status_code == 200
    assert sam.get("/api/push").get_json()["devices"] == 0


@pytest.mark.config(**KEYS)
def test_bad_subscription_rejected(sam):
    assert sam.post("/api/push/subscriptions", json={**SUB, "endpoint": "http://insecure.example.org/x"}).status_code == 422
    assert sam.post("/api/push/subscriptions", json={**SUB, "keys": {"p256dh": "<script>", "auth": "x"}}).status_code == 422


def test_send_reminders_command(app, sam):
    result = app.test_cli_runner().invoke(args=["send-reminders"])
    assert result.exit_code == 0, result.output
    assert "Checked" in result.output


def test_vapid_keys_command(app):
    result = app.test_cli_runner().invoke(args=["vapid-keys"])
    assert result.exit_code == 0
    assert "FLASK_VAPID_PUBLIC_KEY=B" in result.output  # uncompressed P-256 point starts 0x04 -> "B"
