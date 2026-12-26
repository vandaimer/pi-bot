// Fixed guest program, never evaluated by a host interpreter. No socket or file on the guest.
export const guest=String.raw`
import os,sys,ctypes as c,base64,json,time,select
os.environ['DISPLAY']=os.environ.get('DISPLAY') or ':1'
if not os.environ['DISPLAY'].startswith(':'):sys.exit(1)
import gi
gi.require_version('Gdk','3.0')
from gi.repository import Gdk,GLib
display=Gdk.Display.get_default() or Gdk.Display.open(os.environ['DISPLAY'])
if display is None:sys.exit(1)
root=display.get_default_screen().get_root_window()
if root is None:sys.exit(1)
x=c.CDLL('libX11.so.6'); xt=c.CDLL('libXtst.so.6'); ptr=c.c_void_p
x.XOpenDisplay.restype=ptr
x.XKeysymToKeycode.restype=c.c_ubyte
d=ptr(x.XOpenDisplay(None))
if not d:sys.exit(1)
keys=set();buttons=0
w,h=root.get_width(),root.get_height()
def mask(value):
 global buttons
 for i in range(5):
  bit=1<<i
  if (buttons^value)&bit:xt.XTestFakeButtonEvent(d,i+1,int(bool(value&bit)),0)
 buttons=value
def reset():
 mask(0)
 for code in keys:xt.XTestFakeKeyEvent(d,code,0,0)
 keys.clear();x.XFlush(d)
def input_rows(rows):
 if not rows:reset();return
 for row in rows:
  if row[0]==5:
   _,b,a,y=row
   xt.XTestFakeMotionEvent(d,-1,a*(w-1)//65535,y*(h-1)//65535,0)
   mask(b)
  elif row[0]==4:
   _,down,sym=row
   code=x.XKeysymToKeycode(d,sym)
   if code:
    xt.XTestFakeKeyEvent(d,code,down,0)
    if down:keys.add(code)
    else:keys.discard(code)
 x.XFlush(d)
def frame():
 global w,h
 w,h=root.get_width(),root.get_height()
 if not (0<w<=8192 and 0<h<=8192 and w*h<=16777216):sys.exit(1)
 p=Gdk.pixbuf_get_from_window(root,0,0,w,h)
 ok,data=p.save_to_bufferv('jpeg',['quality'],['82'])
 if not ok or len(data)>2200000:sys.exit(1)
 print(base64.b64encode(data).decode('ascii'),flush=True)
# X11 selection data is served by its owner on demand, not stored by the server.
# Pump GTK while the viewer is alive. Never request persistence or monitor changes.
clipboard=None
context=None
offered=False
def clear():
 global offered
 if offered:
  offered=False
  clipboard.clear()
def transfer(line):
 global clipboard,context,offered
 tag,payload=line.decode('ascii').split(':',1)
 def reply(value=''):
  print(tag+':'+value,flush=True)
 def received(_,text,*args):
  raw=text.encode('utf8') if text and len(text)<=16384 else b''
  reply(base64.b64encode(raw).decode('ascii') if len(raw)<=16384 else '')
 try:
  if clipboard is None:
   gi.require_version('Gtk','3.0')
   from gi.repository import Gtk
   context=GLib.MainContext.default()
   clipboard=Gtk.Clipboard.get_for_display(display,Gdk.SELECTION_CLIPBOARD)
  if tag.startswith(('c','t')):
   # Wait for the application's new selection instead of returning stale text
   # (Ctrl+C in a terminal can be an interrupt, not a copy).
   for _ in range(32):
    if not context.iteration(False):break
   changed=[]
   def owner_changed(*args):changed.append(True)
   handler=clipboard.connect('owner-change',owner_changed)
   reset()
   mods=[0xffe3]+([0xffe1] if tag.startswith('t') else [])
   chord=mods+[ord('c')]
   input_rows([[4,1,k] for k in chord]+[[4,0,k] for k in reversed(chord)])
   def finish():
    clipboard.disconnect(handler)
    if changed:clipboard.request_text(received,None)
    else:reply()
    return False
   GLib.timeout_add(220,finish)
  elif tag.startswith('r'):
   clipboard.request_text(received,None)
  else:
   raw=base64.b64decode(payload,validate=True)
   if not raw or len(raw)>16384 or b'\0' in raw:return reply()
   clipboard.set_text(raw.decode('utf8'),-1)
   offered=True
   # GTK and XTest use separate X connections. Flush selection ownership first.
   display.sync()
   reply('ok')
 except Exception:
  reply()
buf=b'';last=time.monotonic();last_input=last
try:
 while time.monotonic()-last<8:
  if (keys or buttons) and time.monotonic()-last_input>3:reset()
  if context:
   for _ in range(32):
    if not context.iteration(False):break
  if not select.select([0],[],[],0.025 if context else 0.4)[0]:continue
  data=os.read(0,65536)
  if not data:break
  last=time.monotonic();buf+=data
  while b'\n' in buf:
   line,buf=buf.split(b'\n',1)
   if line==b'f':frame()
   elif line==b'clear':clear()
   elif line.startswith((b'r',b'w',b'c',b't')):transfer(line)
   else:input_rows(json.loads(line));last_input=last
finally:reset();clear()
`;
