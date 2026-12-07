"""Profile picture: either a preset icon chosen in the app, or a photo re-encoded on the server.

The photo is decoded and written again as a small WebP (OWASP file upload cheat sheet): whatever the
browser sent, only pixels are kept, so EXIF data (camera, GPS position) and any embedded payload are
dropped, and the stored size is bounded.
"""

import base64
import binascii
import io
import re

from PIL import Image, ImageOps, UnidentifiedImageError

from core.exceptions import ValidationError

AVATAR_SIZE = 256  # px, square; enough for the 2x display of the largest avatar (96 px)
MAX_UPLOAD_BYTES = 2 * 1024 * 1024  # same limit as the profile dialog
# Refuses decompression bombs: a tiny file that expands into a huge bitmap.
MAX_SOURCE_PIXELS = 40_000_000
WEBP_QUALITY = 85
# Icons are drawn by the frontend; the server only keeps their identifier.
PRESET_PATTERN = re.compile(r"^[a-z][a-z-]{0,39}$")

_DATA_URL = re.compile(r"^data:(image/(?:jpeg|png|webp));base64,([A-Za-z0-9+/=\s]+)$")
_ALLOWED_FORMATS = frozenset({"JPEG", "PNG", "WEBP"})


class InvalidImageError(ValidationError):
    code = "invalid_image"

    def __init__(self) -> None:
        super().__init__("Image refusée : JPEG, PNG ou WebP de 2 Mo maximum")


def normalize_photo(data_url: str) -> bytes:
    """Decode a JPEG/PNG/WebP data URL and return a square 256 px WebP; raise InvalidImageError otherwise."""
    match = _DATA_URL.match(data_url)
    if match is None:
        raise InvalidImageError()
    try:
        raw = base64.b64decode(match.group(2), validate=False)
    except (binascii.Error, ValueError):
        raise InvalidImageError() from None
    if not raw or len(raw) > MAX_UPLOAD_BYTES:
        raise InvalidImageError()
    try:
        with Image.open(io.BytesIO(raw)) as source:
            # The declared type is not trusted: the decoder must recognise one of the allowed formats.
            if source.format not in _ALLOWED_FORMATS or source.width * source.height > MAX_SOURCE_PIXELS:
                raise InvalidImageError()
            # Phone photos are often stored sideways with an EXIF rotation flag: apply it before dropping EXIF.
            upright = ImageOps.exif_transpose(source)
            picture = ImageOps.fit(upright.convert("RGBA"), (AVATAR_SIZE, AVATAR_SIZE), Image.Resampling.LANCZOS)
    except (UnidentifiedImageError, OSError, Image.DecompressionBombError):
        raise InvalidImageError() from None
    output = io.BytesIO()
    picture.save(output, format="WEBP", quality=WEBP_QUALITY)
    return output.getvalue()


def avatar_value(preset: str | None, image: bytes | None) -> str | None:
    """What the frontend displays: the preset identifier, or the photo as a data URL."""
    if image:
        return "data:image/webp;base64," + base64.b64encode(image).decode("ascii")
    return preset
