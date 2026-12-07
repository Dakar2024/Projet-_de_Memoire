import base64
import io

import pytest
from PIL import Image

from features.auth.avatar import AVATAR_SIZE, InvalidImageError, avatar_value, normalize_photo


def _data_url(image: Image.Image, fmt: str, mime: str, **save) -> str:
    buffer = io.BytesIO()
    image.save(buffer, format=fmt, **save)
    return f"data:{mime};base64," + base64.b64encode(buffer.getvalue()).decode()


def _decode(webp: bytes) -> Image.Image:
    return Image.open(io.BytesIO(webp))


@pytest.mark.parametrize(("fmt", "mime"), [("JPEG", "image/jpeg"), ("PNG", "image/png"), ("WEBP", "image/webp")])
def test_a_photo_becomes_a_small_square_webp(fmt: str, mime: str):
    photo = Image.new("RGB", (1200, 800), "teal")
    result = _decode(normalize_photo(_data_url(photo, fmt, mime)))
    assert (result.format, result.size) == ("WEBP", (AVATAR_SIZE, AVATAR_SIZE))


def test_location_and_camera_metadata_are_dropped():
    exif = Image.Exif()
    exif[0x010F] = "PhoneMaker"  # Make
    exif[0x8825] = {2: (14.0, 41.0, 0.0)}  # GPS latitude
    photo = Image.new("RGB", (400, 400), "white")
    result = _decode(normalize_photo(_data_url(photo, "JPEG", "image/jpeg", exif=exif)))
    assert not result.getexif()


def test_the_declared_type_is_not_trusted():
    gif = Image.new("RGB", (10, 10))
    with pytest.raises(InvalidImageError):
        normalize_photo(_data_url(gif, "GIF", "image/png"))


@pytest.mark.parametrize(
    "value",
    [
        "data:image/svg+xml;base64,PHN2Zz48L3N2Zz4=",  # SVG can carry scripts
        "data:image/png;base64,bm90IGFuIGltYWdl",  # "not an image"
        "data:image/png;base64,",
        "https://example.org/photo.png",
    ],
)
def test_anything_but_a_real_jpeg_png_or_webp_is_refused(value: str):
    with pytest.raises(InvalidImageError) as info:
        normalize_photo(value)
    assert info.value.status == 422


def test_an_oversized_upload_is_refused_before_decoding():
    too_big = "data:image/png;base64," + base64.b64encode(b"\0" * (2 * 1024 * 1024 + 1)).decode()
    with pytest.raises(InvalidImageError):
        normalize_photo(too_big)


def test_the_displayed_value_prefers_the_photo():
    assert avatar_value("dna", None) == "dna"
    assert avatar_value(None, None) is None
    assert avatar_value("dna", b"abc") == "data:image/webp;base64,YWJj"
