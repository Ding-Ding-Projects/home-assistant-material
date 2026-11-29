"""Verify that requested Anvil chunks were persisted with completed generation status."""

from contextlib import ExitStack
from pathlib import Path
from struct import unpack_from
import zlib


class ChunkDataError(ValueError):
    """The chunk is incomplete, unavailable or exceeds supported format limits."""


def _status(payload: bytes) -> bytes:
    """Read only the root Status or legacy Level.Status tags in bounded NBT."""
    offset = 0
    remaining_tags = 1_000_000

    def take(count: int) -> bytes:
        nonlocal offset
        if count < 0 or offset + count > len(payload):
            raise ChunkDataError("Invalid chunk NBT length")
        pos = offset
        offset += count
        return payload[pos:offset]

    def number(size: int, signed: bool = False) -> int:
        return int.from_bytes(take(size), "big", signed=signed)

    def text() -> bytes:
        return take(number(2))

    def skip(kind: int, depth: int, relevant: bool = False) -> bytes | None:
        nonlocal offset, remaining_tags
        remaining_tags -= 1
        if remaining_tags < 0 or depth > 64:
            raise ChunkDataError("Chunk NBT complexity limit exceeded")
        widths = (0, 1, 2, 4, 8, 4, 8)
        if 1 <= kind <= 6:
            take(widths[kind])
        elif kind in (7, 11, 12):
            size = number(4, True) * {7: 1, 11: 4, 12: 8}[kind]
            take(size)
        elif kind == 8:
            text()
        elif kind == 9:
            child = number(1)
            count = number(4, True)
            if not 0 <= count <= remaining_tags:
                raise ChunkDataError("Invalid chunk NBT list")
            if 1 <= child <= 6:
                take(count * widths[child])
            else:
                for _ in range(count):
                    skip(child, depth + 1)
        elif kind == 10:
            while (child := number(1)) != 0:
                name = text()
                if relevant and child == 8 and name == b"Status":
                    return text()
                result = skip(
                    child, depth + 1, relevant and depth == 0 and name == b"Level"
                )
                if result is not None:
                    return result
        else:
            raise ChunkDataError("Unexpected chunk NBT type")
        return None

    if number(1) != 10:
        raise ChunkDataError("Expected a chunk NBT compound")
    text()
    return skip(10, 0, True) or b""


def batch_saved(region: Path, cells: list[tuple[int, int]]) -> bool:
    """Return true only for saved full chunks, never merely a populated header."""
    with ExitStack() as stack:
        files = {}
        for block_x, block_z in cells:
            x, z = block_x // 16, block_z // 16
            path = region / f"r.{x // 32}.{z // 32}.mca"
            if path not in files:
                try:
                    handle = stack.enter_context(path.open("rb"))
                except FileNotFoundError:
                    return False
                files[path] = handle, handle.read(4096)
            handle, header = files[path]
            index = 4 * ((x % 32) + 32 * (z % 32))
            if index + 4 > len(header):
                return False
            location = unpack_from(">I", header, index)[0]
            sector, allocated = location >> 8, location & 255
            if sector < 2 or not allocated:
                return False
            handle.seek(sector * 4096)
            length = int.from_bytes(handle.read(4), "big")
            method = handle.read(1)
            if not 1 < length <= 4096 * allocated - 4 or method not in (
                b"\x01",
                b"\x02",
                b"\x03",
            ):
                raise ChunkDataError("Unsupported chunk storage or compression")
            data = handle.read(length - 1)
            if len(data) != length - 1:
                return False
            if method != b"\x03":
                decoder = zlib.decompressobj(31 if method == b"\x01" else 15)
                data = decoder.decompress(data, 16 * 1024**2 + 1)
                if len(data) > 16 * 1024**2 or not decoder.eof:
                    raise ChunkDataError("Chunk decompression exceeded the limit")
            if _status(data) not in (b"full", b"minecraft:full"):
                return False
    return True
