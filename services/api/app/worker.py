from __future__ import annotations

import logging
import signal
import threading
from types import FrameType

from app.core.config import get_settings
from app.core.db import init_db
from app.services.jobs import process_next_queued_job, recover_interrupted_jobs

logger = logging.getLogger(__name__)


def main() -> None:
    logging.basicConfig(
        level=logging.INFO,
        format="%(asctime)s %(levelname)s %(name)s %(message)s",
    )
    settings = get_settings()
    stop = threading.Event()

    def _stop(_signum: int, _frame: FrameType | None) -> None:
        stop.set()

    signal.signal(signal.SIGINT, _stop)
    signal.signal(signal.SIGTERM, _stop)

    init_db()
    recover_interrupted_jobs()
    logger.info("Job worker started; polling every %ss", settings.job_poll_seconds)
    while not stop.is_set():
        try:
            if not process_next_queued_job():
                stop.wait(settings.job_poll_seconds)
        except Exception:  # noqa: BLE001
            logger.exception("Worker loop failed while processing a job.")
            stop.wait(settings.job_poll_seconds)
    logger.info("Job worker stopped.")


if __name__ == "__main__":
    main()
