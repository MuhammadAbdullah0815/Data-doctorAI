from __future__ import annotations

import hashlib
import shutil
import uuid
from pathlib import Path

import pandas as pd
from fastapi import UploadFile

from app.core.config import get_settings
from app.core.errors import AppError


class StorageService:
    def __init__(self) -> None:
        self.root = get_settings().storage_dir.resolve()
        self.root.mkdir(parents=True, exist_ok=True)

    def absolute(self, relative_path: str | Path) -> Path:
        path = Path(relative_path)
        if path.is_absolute():
            resolved = path.resolve()
        else:
            resolved = (self.root / path).resolve()
        if resolved != self.root and not resolved.is_relative_to(self.root):
            raise AppError("Invalid storage path.", code="invalid_path", status_code=400)
        return resolved

    def relative(self, absolute_path: Path) -> str:
        return absolute_path.resolve().relative_to(self.root).as_posix()

    def ensure_dir(self, relative_dir: str | Path) -> Path:
        directory = self.absolute(relative_dir)
        directory.mkdir(parents=True, exist_ok=True)
        return directory

    def save_upload(
        self,
        upload: UploadFile,
        relative_dir: str | Path,
        *,
        max_bytes: int,
        filename: str | None = None,
    ) -> tuple[str, int, str]:
        directory = self.ensure_dir(relative_dir)
        original_name = Path(filename or upload.filename or "upload.csv").name
        suffix = Path(original_name).suffix.lower()
        target = directory / f"{uuid.uuid4().hex}{suffix}"
        digest = hashlib.sha256()
        size = 0
        try:
            with target.open("wb") as handle:
                while True:
                    chunk = upload.file.read(1024 * 1024)
                    if not chunk:
                        break
                    size += len(chunk)
                    if size > max_bytes:
                        raise AppError(
                            f"File exceeds the {get_settings().max_upload_mb} MB upload limit.",
                            code="file_too_large",
                            status_code=413,
                        )
                    digest.update(chunk)
                    handle.write(chunk)
        except Exception:
            target.unlink(missing_ok=True)
            raise
        finally:
            upload.file.close()
        if size == 0:
            target.unlink(missing_ok=True)
            raise AppError("The uploaded file is empty.", code="empty_file", status_code=400)
        return self.relative(target), size, digest.hexdigest()

    def save_bytes(
        self, data: bytes, relative_dir: str | Path, filename: str
    ) -> tuple[str, int, str]:
        directory = self.ensure_dir(relative_dir)
        target = directory / Path(filename).name
        target.write_bytes(data)
        return self.relative(target), len(data), hashlib.sha256(data).hexdigest()

    def save_text(self, text: str, relative_dir: str | Path, filename: str) -> tuple[str, int, str]:
        return self.save_bytes(text.encode("utf-8"), relative_dir, filename)

    def save_dataframe_parquet(
        self, frame: pd.DataFrame, relative_dir: str | Path, filename: str
    ) -> str:
        directory = self.ensure_dir(relative_dir)
        target = directory / Path(filename).name
        frame.to_parquet(target, index=False)
        return self.relative(target)

    def read_dataframe(self, relative_path: str, *, use_parquet: bool = True) -> pd.DataFrame:
        path = self.absolute(relative_path)
        if not path.exists():
            raise AppError("Stored data file is missing.", code="file_missing", status_code=500)
        if use_parquet and path.suffix.lower() == ".parquet":
            return pd.read_parquet(path)
        if path.suffix.lower() in {".xlsx", ".xls"}:
            return pd.read_excel(path)
        return pd.read_csv(path)

    def copy_file(self, source_relative: str, relative_dir: str | Path, filename: str) -> str:
        source = self.absolute(source_relative)
        directory = self.ensure_dir(relative_dir)
        target = directory / Path(filename).name
        shutil.copy2(source, target)
        return self.relative(target)

    def delete_file(self, relative_path: str) -> None:
        self.absolute(relative_path).unlink(missing_ok=True)

    def sha256_file(self, relative_path: str) -> str:
        digest = hashlib.sha256()
        with self.absolute(relative_path).open("rb") as handle:
            for chunk in iter(lambda: handle.read(1024 * 1024), b""):
                digest.update(chunk)
        return digest.hexdigest()

    def file_size(self, relative_path: str) -> int:
        return self.absolute(relative_path).stat().st_size

    def project_dir(self, user_id: int, project_id: int) -> str:
        return f"users/{user_id}/projects/{project_id}"

    def dataset_dir(self, user_id: int, project_id: int, dataset_id: int) -> str:
        return f"{self.project_dir(user_id, project_id)}/datasets/{dataset_id}"

    def artifact_dir(self, user_id: int, project_id: int, kind: str, key: int | str) -> str:
        return f"{self.project_dir(user_id, project_id)}/artifacts/{kind}/{key}"


storage = StorageService()
