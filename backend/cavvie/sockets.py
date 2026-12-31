"""Socket.IO: server -> browser pushes only (new chat messages, posts, notifications).

Clients never write through the socket: every change goes through the CSRF-protected
JSON API, which then broadcasts. That keeps one validation and auth path.
"""

from __future__ import annotations

from flask_login import current_user
from flask_socketio import SocketIO, join_room


def register(socketio: SocketIO) -> None:
    @socketio.on("connect")
    def on_connect(auth=None):  # noqa: ARG001 - Socket.IO passes the auth payload
        if not current_user.is_authenticated or current_user.must_change_password:
            return False  # refuse the connection
        join_room("group")
        join_room(f"user:{current_user.id}")
        return True
