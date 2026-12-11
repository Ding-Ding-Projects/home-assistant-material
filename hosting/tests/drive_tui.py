import os, pty, time, select, re
pid, fd = pty.fork()
if pid == 0:
    os.environ['TERM'] = 'xterm'
    os.execvp('bash', ['bash', '-c', '. ./setup.sh; host_setup; echo "EXIT $?"'])
out = b''
def drain(t=0.4):
    global out
    end = time.time() + t
    while time.time() < end:
        r, _, _ = select.select([fd], [], [], 0.05)
        if r:
            try: out += os.read(fd, 65536)
            except OSError: return
def send(s, t=0.4):
    os.write(fd, s.encode()); drain(t)
drain(1.0)
send('\x1b[B')          # Down: Full
send('\r')              # choose Full
send('<\r')             # Back from the port question
send('\x1b[A')          # Up: Plain
send('\r')              # choose Plain
send('9125\r')          # port
send('\r')              # time zone default
send('\r')              # tag default
send('\r')              # token: keep (not set)
send('\r', 1.0)         # review: Save (default)
drain(1.0)
text = re.sub(rb'\x1b\[[0-9;?]*[A-Za-z]', b'', out).decode(errors='replace')
for line in text.splitlines():
    if any(k in line for k in ('Hosting mode', '> ', 'Mode:', 'Port:', 'Saved', 'EXIT', 'Port on this')):
        print(line.strip()[:110])
