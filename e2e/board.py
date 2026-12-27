"""A pretend board on a pseudo-terminal. Prints the port path, then obeys commands on stdin:

  send N   print N packets at once        write TEXT   print one line
Whatever the app sends to the board is reported on stdout as "got ...".
"""
import os, sys, threading, tty

board, port = os.openpty()
tty.setraw(port)
print(os.ttyname(port), flush=True)
# This process must not count as a program using the port.
os.close(port)


def listen():
    while True:
        try:
            print("got", repr(os.read(board, 1024)), flush=True)
        except OSError:
            threading.Event().wait(0.05)


threading.Thread(target=listen, daemon=True).start()
count = 0
for command in sys.stdin:
    name, _, arg = command.strip().partition(" ")
    if name == "send":
        data = "".join(f"count:{count + i},twice:{(count + i) * 2}\r\n" for i in range(int(arg))).encode()
        count += int(arg)
        while data:
            data = data[os.write(board, data):]
    elif name == "write":
        os.write(board, arg.encode() + b"\r\n")
