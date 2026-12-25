"""One-use approval tickets for the single-process, local Engineering workspace."""
from secrets import token_urlsafe
from threading import Lock
from time import monotonic

from pydantic import BaseModel


WRITES = {
    "experiment": "Simpan satu simulasi wave dengan konfigurasi aktif.",
    "test_recommendation": "Uji dan simpan hingga tiga perubahan terpisah untuk shift ini.",
    "optimize_shift": "Bandingkan dan simpan hingga enam skenario untuk shift ini.",
}


class Approval(BaseModel):
    ticket: str
    summary: str


class Approvals:
    def __init__(self):
        self.lock = Lock()
        self.pending = {}

    def issue(self, request):
        now = monotonic()
        ticket = token_urlsafe()
        with self.lock:
            self.pending = {k:v for k,v in self.pending.items() if v[0] > now}
            if len(self.pending) >= 64:
                self.pending.pop(next(iter(self.pending)))
            self.pending[ticket] = now + 120, request
        return Approval(ticket=ticket, summary=WRITES[request.action])

    def consume(self, ticket, request):
        with self.lock:
            expiry, expected = self.pending.pop(ticket, (0, None))
        return expiry > monotonic() and expected == request
