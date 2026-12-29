export type ApiEnvelope<T> = {
  ok: boolean;
  error?: string;
  code?: string;
  server_time?: number;
  data?: T;
};

export function requestTcp<T>(
  request: Record<string, unknown>,
  timeoutMs = 15000,
): Promise<ApiEnvelope<T>> {
  return new Promise((resolve, reject) => {
    const scheme = window.location.protocol === "https:" ? "wss://" : "ws://";
    const socket = new WebSocket(scheme + window.location.host + "/tcp");
    let settled = false;
    const finish = (callback: () => void) => {
      if (settled) return;
      settled = true;
      clearTimeout(timeout);
      callback();
      if (socket.readyState < WebSocket.CLOSING) socket.close();
    };
    const timeout = setTimeout(
      () => finish(() => reject(new Error("Máy chủ phản hồi quá thời gian."))),
      timeoutMs,
    );

    socket.onopen = () => socket.send(JSON.stringify(request));
    socket.onmessage = (event) =>
      finish(() => {
        try {
          resolve(JSON.parse(event.data) as ApiEnvelope<T>);
        } catch {
          reject(new Error("Phản hồi TCP không đúng định dạng JSON."));
        }
      });
    socket.onerror = () =>
      finish(() =>
        reject(new Error("Không kết nối được tới dịch vụ TCP của máy chủ.")),
      );
    socket.onclose = () =>
      finish(() =>
        reject(new Error("Kết nối tới dịch vụ TCP đã đóng trước khi có phản hồi.")),
      );
  });
}
