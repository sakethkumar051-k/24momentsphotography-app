#!/usr/bin/env python3
"""Inspect a built APK without SDK tools; no network or device writes.

Checks API target, sensitive permissions, 64-bit ELF LOAD alignment, and
uncompressed library ZIP alignment. This supplements (not replaces) a
16 KB device run and Play Console's AAB checks.
"""
import argparse
import json
import struct
import zipfile


def manifest_nodes(data):
    strings = []
    offset = struct.unpack_from('<H', data, 2)[0]
    while offset < len(data):
        kind, header_size, size = struct.unpack_from('<HHI', data, offset)
        if size < header_size or not size:
            raise ValueError('Invalid binary XML chunk')
        if kind == 1:
            count, _, flags, start = struct.unpack_from('<IIII', data, offset + 8)
            positions = struct.unpack_from(f'<{count}I', data, offset + header_size)
            def decode(position):
                p = offset + start + position
                def length(pos, wide=False):
                    fmt, step, bit = ('<H', 2, 0x8000) if wide else ('<B', 1, 0x80)
                    value = struct.unpack_from(fmt, data, pos)[0]
                    pos += step
                    if value & bit:
                        value = ((value & (bit - 1)) << (15 if wide else 8)) + struct.unpack_from(fmt, data, pos)[0]
                        pos += step
                    return value, pos
                if flags & 0x100:
                    _, p = length(p)
                    n, p = length(p)
                    return data[p:p+n].decode('utf-8')
                n, p = length(p, True)
                return data[p:p+n*2].decode('utf-16le')
            strings = [decode(p) for p in positions]
        elif kind == 0x102:
            _, name, attr_start, attr_size, count = struct.unpack_from('<IIHHH', data, offset + 16)
            attrs = {}
            for i in range(count):
                pos = offset + 16 + attr_start + i * attr_size
                _, key, raw, _, _, value_type, value = struct.unpack_from('<IIIHBBI', data, pos)
                attrs[strings[key]] = strings[raw] if raw != 0xffffffff else strings[value] if value_type == 3 else bool(value) if value_type == 0x12 else value
            yield strings[name], attrs
        offset += size


def inspect(apk):
    failures = []
    with zipfile.ZipFile(apk) as archive, open(apk, 'rb') as raw:
        nodes = list(manifest_nodes(archive.read('AndroidManifest.xml')))
        attrs = lambda name: [a for n, a in nodes if n == name]
        sdk = attrs('uses-sdk')[0]
        permissions = attrs('uses-permission')
        names = {p['name'] for p in permissions}
        forbidden = {
            'android.permission.ACCESS_BACKGROUND_LOCATION', 'android.permission.CAMERA',
            'android.permission.RECORD_AUDIO', 'android.permission.READ_EXTERNAL_STORAGE',
            'android.permission.READ_MEDIA_IMAGES', 'android.permission.READ_MEDIA_VIDEO',
            'android.permission.READ_MEDIA_AUDIO', 'android.permission.READ_MEDIA_VISUAL_USER_SELECTED',
            'android.permission.SYSTEM_ALERT_WINDOW', 'com.google.android.gms.permission.AD_ID',
        }
        failures.extend(f'Unexpected permission: {p}' for p in sorted(names & forbidden))
        if sdk.get('targetSdkVersion', 0) < 36:
            failures.append('Android target SDK must be at least 36')
        for p in permissions:
            if p['name'] == 'android.permission.WRITE_EXTERNAL_STORAGE' and p.get('maxSdkVersion', 1000) > 32:
                failures.append('Legacy photo-save permission must be capped at API 32')
        libraries = []
        for info in archive.infolist():
            if not info.filename.startswith('lib/') or not info.filename.endswith('.so'):
                continue
            data = archive.read(info)
            if data[:4] != b'\x7fELF':
                failures.append(f'Invalid ELF: {info.filename}')
                continue
            is64 = data[4] == 2
            endian = '<' if data[5] == 1 else '>'
            if is64:
                phoff = struct.unpack_from(endian + 'Q', data, 32)[0]
                entsize, count = struct.unpack_from(endian + 'HH', data, 54)
            else:
                phoff = struct.unpack_from(endian + 'I', data, 28)[0]
                entsize, count = struct.unpack_from(endian + 'HH', data, 42)
            alignments = []
            for i in range(count):
                pos = phoff + i * entsize
                if struct.unpack_from(endian + 'I', data, pos)[0] == 1:
                    alignments.append(struct.unpack_from(endian + ('Q' if is64 else 'I'), data, pos + (48 if is64 else 28))[0])
            if is64 and any(a < 16384 for a in alignments):
                failures.append(f'64-bit ELF below 16 KB alignment: {info.filename}')
            raw.seek(info.header_offset + 26)
            name_len, extra_len = struct.unpack('<HH', raw.read(4))
            zip_offset = info.header_offset + 30 + name_len + extra_len
            stored = info.compress_type == zipfile.ZIP_STORED
            if is64 and stored and zip_offset % 16384:
                failures.append(f'Uncompressed 64-bit library ZIP offset not 16 KB aligned: {info.filename}')
            libraries.append({'path': info.filename, 'bits': 64 if is64 else 32, 'loadAlignments': alignments, 'compressed': not stored, 'zipOffset': zip_offset})
        app = attrs('application')[0]
        if app.get('debuggable', False):
            failures.append('Store application must not be debuggable')
        return {'package': attrs('manifest')[0].get('package'), 'sdk': sdk, 'permissions': permissions,
                'debuggable': app.get('debuggable', False), 'nativeLibraryCount': len(libraries),
                'native64BitLibraryCount': sum(l['bits'] == 64 for l in libraries),
                'failures': failures, 'libraries': libraries}


if __name__ == '__main__':
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('apk')
    parser.add_argument('--output')
    args = parser.parse_args()
    report = inspect(args.apk)
    if args.output:
        with open(args.output, 'w') as f:
            json.dump(report, f, indent=2)
            f.write('\n')
    print(json.dumps({k:v for k,v in report.items() if k != 'libraries'}, indent=2))
    raise SystemExit(bool(report['failures']))
