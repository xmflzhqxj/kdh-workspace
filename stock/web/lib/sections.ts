/**
 * 홈 화면의 주식 묶음(탭) 목록. 홈 탭, 설정의 알림 선택, 푸시 내용이 모두 이 목록 하나를 따른다.
 * 묶음을 늘리려면 여기에 한 줄을 더하고 sectionOf 에 들어갈 조건만 적으면 설정 화면과 알림에 같이 나타난다.
 */
import { db } from "./db";
import type { Item } from "./types";

export interface Section {
  id: string;
  name: string; // 홈 탭 이름이자 설정의 줄 이름
  hint: string; // 설정에서 이름 아래에 적는 알림 내용
  held: boolean; // 내가 가진 종목인지. 가진 것은 매수·매도, 안 가진 것은 매수만 알린다
  on: boolean; // 처음에 켜져 있는지
}

export const SECTIONS: Section[] = [
  { id: "stock", name: "개별주", hint: "보유 중인 개별 주식의 매수·매도", held: true, on: true },
  { id: "etf", name: "ETF", hint: "보유 중인 ETF의 매수·매도", held: true, on: false },
  { id: "top", name: "Top 10", hint: "보유하지 않은 종목 중 살 만한 것", held: false, on: true },
  { id: "watch", name: "관심", hint: "보유하지 않은 관심 종목 중 살 만한 것", held: false, on: true },
];

/** 종목이 홈 화면의 어느 묶음에 들어가는지 (Dashboard 의 탭 나누기와 같다) */
export function sectionOf(i: Pick<Item, "qty" | "kind" | "rank">): Section["id"] {
  if (i.qty > 0) return i.kind === "etf" ? "etf" : "stock";
  return i.rank ? "top" : "watch";
}

/** 묶음 id → 켬/끔. 값이 없는 묶음(새로 생긴 것)은 그 묶음의 기본값(on)을 따른다 */
export type Prefs = Record<string, boolean>;

export const enabled = (prefs: Prefs | null | undefined, s: Section) => prefs?.[s.id] ?? s.on;

export const loadPrefs = async () => (await db.get<Prefs>("notify_sections")) ?? {};
