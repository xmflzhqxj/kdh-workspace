import { db } from "./db";
import { sendPush } from "./push";

export const DEFAULT_EXPIRY = "2027-12-12";

export async function daysLeft() {
  const date = (await db.get<string>("api_expiry")) ?? DEFAULT_EXPIRY;
  const today = new Date(Date.now() + 9 * 3600e3).toISOString().slice(0, 10);
  return { date, days: Math.round((Date.parse(date) - Date.parse(today)) / 86400e3) };
}

/** KB 는 API 갱신을 프로그램으로 할 수 있는 창구를 안내하지 않으므로 알림으로 대신한다. */
export async function remindExpiry(origin: string) {
  const { date, days } = await daysLeft();
  if (![7, 1, 0].includes(days)) return;
  const title = days === 0 ? "KB Open API 오늘 만료" : `KB Open API 만료 ${days}일 전`;
  const body = `${date} 에 만료됩니다. KB증권 홈페이지의 Open API 메뉴에서 갱신한 뒤, 앱의 만료일을 고쳐 주세요.`;
  const { added } = await db.addAlert(`expiry:${date}:${days}`, title, body);
  if (added) await sendPush(origin, { title, body, url: "/" });
}
