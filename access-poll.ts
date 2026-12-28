// A slow read must not be superseded by every subsequent tick. Explicit
// control changes still bypass the poll and invalidate older replies.
export function pollAccess(read: () => Promise<void>) {
  let reading = false;
  async function tick() {
    if (reading) return;
    reading = true;
    try {
      await read();
    } finally {
      reading = false;
    }
  }
  void tick();
  const timer = setInterval(tick, 1500);
  return () => clearInterval(timer);
}
