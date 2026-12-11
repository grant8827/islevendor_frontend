import { useEffect, useState } from 'react';
import { apiRequest } from '../../api/client.js';
import { getSocket } from '../../lib/socket.js';

/** How many order messages are waiting, kept live. For a tab badge. */
export default function useOrderMessagesUnread() {
  const [count, setCount] = useState(0);
  useEffect(() => {
    const load = () => apiRequest('/messages/unread').then((r) => setCount(r.count)).catch(() => {});
    load();
    const socket = getSocket();
    socket?.on('ORDER_MESSAGE', load);
    const timer = setInterval(load, 60_000);
    return () => {
      socket?.off('ORDER_MESSAGE', load);
      clearInterval(timer);
    };
  }, []);
  return count;
}
