import { landmarks, scenarios, type Landmark, type Language } from "./world";

type Words = Record<Language, string>;
type Destination = "housing" | "market";
export type DialogueChoice = {
  id: string;
  question: Words;
  reply: Words;
  action: Destination | "payments";
};

const stationToHousing = {
  id: `Dari stasiun, perkiraan waktu komuter ke Kos Mandiri ${scenarios.kos.commute} menit. Apartemen Nusa sekitar ${scenarios.apartment.commute} menit. Bandingkan sewanya saat tiba.`,
  en: `From the station, allow ${scenarios.kos.commute} minutes to the boarding room or about ${scenarios.apartment.commute} minutes to Nusa apartment. Compare the rent when you arrive.`,
};

export const conversations: Partial<Record<Landmark["id"], DialogueChoice[]>> = {
  station: [
    {
      id: "commute",
      question: { id: "Berapa lama waktu komuternya?", en: "How long is the commute?" },
      reply: stationToHousing,
      action: "housing",
    },
    {
      id: "daily",
      question: { id: "Bagaimana menghitung biaya harian?", en: "How can I budget for each day?" },
      reply: {
        id: "Catat ongkos pulang-pergi dan jumlah hari kerja. Di ruko, Sari bisa bantu mengenali pengeluaran rutin lainnya.",
        en: "Start with the round-trip fare and how often you commute. Sari at the market can help you list the rest of your regular expenses.",
      },
      action: "market",
    },
  ],
  market: [
    {
      id: "essentials",
      question: { id: "Apa saja kebutuhan pokok?", en: "What counts as an essential?" },
      reply: {
        id: "Mulai dari makan, transportasi dan tagihan yang harus dibayar. Masukkan itu dulu, lalu sisihkan cadangan sebelum memilih nominal tabungan.",
        en: "Start with food, commuting and bills that are due. Set those aside and keep a buffer before choosing how much to save.",
      },
      action: "payments",
    },
    {
      id: "rent",
      question: { id: "Di mana saya bisa membandingkan sewa?", en: "Where can I compare rent?" },
      reply: {
        id: "Arif bisa membandingkan sewa kos dan apartemen beserta waktu tempuhnya. Pilih opsi yang sesuai dengan rutinitas dan anggaranmu.",
        en: "Arif can compare rent and commute time for both homes. Pick one that fits your routine and budget.",
      },
      action: "housing",
    },
  ],
};

export const dialogueActions = {
  housing: { id: "Lihat pilihan hunian", en: "See housing options" },
  market: { id: "Temui Sari di ruko", en: "Meet Sari at the market" },
  payments: { id: "Tinjau tagihan", en: "Review bills" },
} satisfies Record<DialogueChoice["action"], Words>;

export function dialogueDestination(action: DialogueChoice["action"]) {
  return landmarks.find(({ id }) => id === action);
}
