"""Emit paced terminal output with atomic progress receipts for the desktop soak test."""
import json
import os
import sys
import time

index, receipt = sys.argv[1:]
sequence = 0
written = 0


def save(stopped=False):
    with open(receipt + '.next', 'w') as stream:
        json.dump({'pid': os.getpid(), 'sequence': sequence, 'bytes': written,
                   'stopped': stopped}, stream)
    os.replace(receipt + '.next', receipt)


try:
    save()
    while True:
        row = (f'\x1b[32mROVE-SOAK-{index} {sequence:09d} αβγ\x1b[0m '
               + 'x' * 96 + '\n').encode()
        block = row * 32
        sys.stdout.buffer.write(block)
        sys.stdout.buffer.flush()
        written += len(block)
        sequence += 1
        if sequence % 20 == 0:
            save()
        time.sleep(0.02)
except KeyboardInterrupt:
    sys.stdout.write(f'\nROVE-SOAK-{index}-INTERRUPTED\n')
    sys.stdout.flush()
    save(stopped=True)
    sys.exit(130)
