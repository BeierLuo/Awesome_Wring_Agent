"""Exclusive advisory locks, released when the owning file handle closes."""
import errno
import os
import time


def lock_file(handle, blocking=True):
    if os.name != 'nt':
        import fcntl
        fcntl.flock(handle, fcntl.LOCK_EX | (0 if blocking else fcntl.LOCK_NB))
        return
    import msvcrt
    # Windows permits locking a byte beyond EOF, so empty lock files are safe.
    while True:
        handle.seek(0)
        try:
            msvcrt.locking(handle.fileno(), msvcrt.LK_NBLCK, 1)
            return
        except OSError as exc:
            if exc.errno not in (errno.EACCES, errno.EAGAIN, errno.EDEADLK):
                raise
            if not blocking:
                raise BlockingIOError(errno.EAGAIN, 'File is already locked') from exc
            time.sleep(.05)
