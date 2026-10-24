"""图片上传回归：内存图片、隔离 API、模拟上游，不读取真实用户数据。"""
import io
import os
from pathlib import Path
import sys
import tempfile
import unittest
from types import SimpleNamespace
from unittest.mock import Mock, patch

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
_data = tempfile.TemporaryDirectory(prefix="chatbot-image-input-")
os.environ["CHATBOT_DATA_DIR"] = _data.name
os.environ["CHATBOT_LOG_DIR"] = str(Path(_data.name) / "logs")
os.environ["PYTHON_DOTENV_DISABLED"] = "1"
os.environ.pop("OPENAI_API_KEY", None)
from fastapi import FastAPI
from fastapi.testclient import TestClient
from PIL import Image
import images
from routers.images import router


def picture(fmt="TIFF", mode="RGB", **kwargs):
    output = io.BytesIO()
    Image.new(mode, (40, 20)).save(output, fmt, **kwargs)
    return output.getvalue()


class ImageInputRegression(unittest.TestCase):
    def test_preview_decodes_formats_and_untrusted_extensions(self):
        app = FastAPI()
        app.include_router(router)
        with TestClient(app) as client:
            for fmt, mode in [("TIFF", "RGB"), ("TIFF", "CMYK"), ("TIFF", "RGBA"),
                              ("TIFF", "I;16"), ("PNG", "RGBA"), ("JPEG", "RGB"),
                              ("WEBP", "RGB"), ("BMP", "RGB"), ("GIF", "P")]:
                with self.subTest(fmt=fmt, mode=mode):
                    response = client.post("/api/images/preview", files={"file": ("unknown", picture(fmt, mode), "application/octet-stream")})
                    self.assertEqual(response.status_code, 200, response.text[:100])
                    self.assertEqual(response.headers["content-type"], "image/jpeg")
                    with Image.open(io.BytesIO(response.content)) as preview:
                        self.assertEqual(preview.size, (40, 20))

    def test_invalid_and_oversize_images_fail_cleanly(self):
        app = FastAPI()
        app.include_router(router)
        with TestClient(app) as client:
            response = client.post("/api/images/preview", files={"file": ("fake.tiff", b"not an image")})
            self.assertEqual(response.status_code, 400)
            self.assertIn("无法读取图片", response.json()["detail"])
            with patch("routers.images.MAX_IMAGE_BYTES", 1):
                self.assertEqual(client.post("/api/images/preview", files={"file": ("large.tif", picture())}).status_code, 413)

    def test_multiframe_uses_first_frame(self):
        raw = picture(save_all=True, append_images=[Image.new("RGB", (50, 30), "red")])
        converted, _ = images._normalize_input(raw, "multi.tiff")
        with Image.open(io.BytesIO(converted)) as result:
            self.assertEqual(result.size, (40, 20))
            self.assertEqual(result.format, "PNG")

    def test_edit_sends_png_for_main_references_and_fallback(self):
        for count, fallback in [(0, False), (1, False), (1, True)]:
            with self.subTest(count=count, fallback=fallback):
                client = SimpleNamespace(images=SimpleNamespace(edit=Mock()))
                received = []
                def edit(**kwargs):
                    payload = kwargs["image"]
                    buffers = payload if isinstance(payload, list) else [payload]
                    for buf in buffers:
                        self.assertTrue(buf.name.endswith(".png"))
                        with Image.open(io.BytesIO(buf.read())) as im:
                            self.assertEqual(im.format, "PNG")
                            self.assertEqual(im.size, (40, 20))
                    received.append(len(buffers))
                    if fallback and isinstance(payload, list):
                        raise ValueError("multiple images unsupported")
                    return SimpleNamespace(data=[])
                client.images.edit.side_effect = edit
                with patch.object(images, "get_client", return_value=client):
                    images.edit_image_with_references({}, picture(), "main.tif",
                        [(picture("BMP"), "ref.bmp")] * count, "edit", "", "test", "", "auto")
                self.assertEqual(received, [2, 1] if fallback else [count + 1])

    def test_exif_orientation_and_alpha_are_preserved(self):
        exif = Image.Exif()
        exif[274] = 6
        converted, _ = images._normalize_input(picture("PNG", "RGBA", exif=exif), "wrong.jpg")
        with Image.open(io.BytesIO(converted)) as result:
            self.assertEqual(result.size, (20, 40))
            self.assertEqual(result.mode, "RGBA")


if __name__ == "__main__":
    try:
        unittest.main()
    finally:
        import logging_config as diag
        diag._writer.close()
        _data.cleanup()
