"""Record the SleepGuard prototype over Bluetooth (BLE) into the agreed CSV format.

Works with the current firmware ("Wearable", Nordic UART Service, one line per second).
Needs:  pip install bleak

Run from the ml folder:
    python scripts/ble_logger.py --out ../data/bench/rest_test.csv --minutes 10
Stop early with Ctrl+C; everything recorded so far is already saved.

Also writes <out>.raw.txt with every line exactly as it arrived (for checking problems).
If the device disconnects, the logger keeps trying to reconnect until the time is up;
the missing seconds are written as empty rows.
"""
from __future__ import annotations

import argparse
import asyncio
import sys
import time
from datetime import datetime
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
from sleepguard_ml.converters.device import DeviceCsvWriter, parse_ble_line  # noqa: E402

NUS_TX = "6e400003-b5a3-f393-e0a9-e50e24dcca9e"  # device -> laptop


async def find_device(name: str, address: str | None, timeout: float = 10.0):
    from bleak import BleakScanner
    if address:
        return await BleakScanner.find_device_by_address(address, timeout=timeout)
    return await BleakScanner.find_device_by_name(name, timeout=timeout)


async def run(args):
    from bleak import BleakClient

    out = Path(args.out)
    out.parent.mkdir(parents=True, exist_ok=True)
    if out.exists() and not args.overwrite:
        sys.exit(f"{out} already exists. Use another name or add --overwrite.")

    begin = time.monotonic()
    end = begin + args.minutes * 60 if args.minutes else None
    buf = bytearray()
    stats = {"lines": 0, "last_print": begin}

    with out.open("w", encoding="utf-8", newline="") as fcsv, \
            out.with_suffix(out.suffix + ".raw.txt").open("w", encoding="utf-8") as fraw:
        st = {"writer": None, "t0": None}  # recording starts at the first data line, not at the scan

        def on_data(_, data: bytearray):
            buf.extend(data)
            while b"\n" in buf:
                raw, _, rest = bytes(buf).partition(b"\n")
                buf[:] = rest
                line = raw.decode("utf-8", errors="replace").strip()
                parsed = parse_ble_line(line)
                if st["writer"] is None and parsed is not None:
                    st["t0"] = time.monotonic()
                    st["writer"] = DeviceCsvWriter(fcsv, datetime.now().astimezone())
                now = time.monotonic() - st["t0"] if st["t0"] is not None else 0.0
                fraw.write(f"{now:.2f}\t{line}\n")
                fraw.flush()
                if parsed is None:
                    if line.startswith("ERR"):
                        print(f"  device error: {line}")
                    continue
                writer = st["writer"]
                sec = writer.add(now, parsed)
                stats["lines"] += 1
                if sec is not None and time.monotonic() - stats["last_print"] >= 10:
                    stats["last_print"] = time.monotonic()
                    f, w = parsed.get("finger"), parsed.get("wrist")
                    print(f"  {sec:>5} s | finger SpO2 {f[0] if f else '-'} HR {f[1] if f else '-'} R {f[3] if f else '-'}"
                          f" | wrist SpO2 {w[0] if w else '-'} HR {w[1] if w else '-'} R {w[3] if w else '-'}"
                          f" | valid s: finger {writer.valid['finger']}, wrist {writer.valid['wrist']}")

        try:
            while end is None or time.monotonic() < end:
                print(f"Looking for '{args.name}' ...")
                try:
                    dev = await find_device(args.name, args.address)
                except Exception as e:
                    if "not powered on" in str(e) or "NotAvailable" in type(e).__name__:
                        print("Bluetooth is off on this laptop. Turn it on (Settings > Bluetooth & devices) and run again.")
                        break
                    raise
                if dev is None:
                    print("  not found. Is it on and not connected to a phone? Trying again.")
                    await asyncio.sleep(2)
                    continue
                try:
                    async with BleakClient(dev) as client:
                        print(f"Connected to {dev.name} ({dev.address}). Recording to {out}")
                        buf.clear()
                        await client.start_notify(NUS_TX, on_data)
                        connected_at, warned = time.monotonic(), False
                        while client.is_connected and (end is None or time.monotonic() < end):
                            await asyncio.sleep(0.5)
                            if not warned and stats["lines"] == 0 and time.monotonic() - connected_at > 15:
                                warned = True
                                print("  Connected, but no data for 15 s. Switch the device off and on, "
                                      "then run again (firmware 0.2.1 fixes this).")
                        if not client.is_connected:
                            print("  disconnected, reconnecting ...")
                except Exception as e:  # BLE errors on Windows come in many types
                    print(f"  BLE error: {e}. Reconnecting ...")
                    await asyncio.sleep(2)
        except (KeyboardInterrupt, asyncio.CancelledError):
            pass

        w = st["writer"]
        if w is None:
            print("\nNo data lines were received, so no CSV was kept.")
        else:
            print(f"\nSaved {out}: {w.last + 1} s, {stats['lines']} lines received, "
                  f"valid SpO2 seconds: finger {w.valid['finger']}, wrist {w.valid['wrist']}")


def _drop_empty(out: Path):
    """Remove the files of a run that got no data, so the next run can use the same name."""
    for p in (out, out.with_suffix(out.suffix + ".raw.txt")):
        if p.exists() and p.stat().st_size == 0:
            p.unlink()


def main():
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("--out", required=True, help="CSV file to write, e.g. ../data/bench/rest_test.csv")
    ap.add_argument("--minutes", type=float, default=None, help="stop after this many minutes (default: Ctrl+C)")
    ap.add_argument("--name", default="Wearable", help="BLE name of the device")
    ap.add_argument("--address", default=None, help="BLE address, if there are several devices")
    ap.add_argument("--overwrite", action="store_true")
    args = ap.parse_args()
    try:
        asyncio.run(run(args))
    except KeyboardInterrupt:
        print("\nStopped.")
    finally:
        _drop_empty(Path(args.out))


if __name__ == "__main__":
    main()
