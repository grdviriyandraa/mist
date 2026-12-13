export type Language = "id" | "en";
export type Persona = "raka" | "naya" | "dimas";
type Translation = readonly [string, string];

export function translate(language: Language, words: Translation) {
  return words[language === "id" ? 0 : 1];
}

export const campaigns = {
  commuter: { label: ["Gaji pertama", "First salary"], text: ["Bandingkan kos dan komuter. Mulai rencana dari gaji pertamamu.", "Compare rent and your commute. Make a plan for your first salary."], persona: "raka" },
  campus: { label: ["Kampus & komunitas", "Campus & community"], text: ["Bawa rencana hidup mandiri pulang dari sesi komunitas karier.", "Leave the career community session with an independent living plan."], persona: "raka" },
  together: { label: ["Tata ruang bersama", "Design together"], text: ["Undang pasangan untuk mendesain satu ruang dan menentukan target bersama.", "Invite a partner to design a room and set a shared target."], persona: "raka" },
  creator: { label: ["Ruang kerja kreator", "A creator’s workspace"], text: ["Tata ruang kerja dan coba rencana yang mengikuti pendapatan proyekmu.", "Design a workspace and try a plan that adapts to project income."], persona: "dimas" },
  employer: { label: ["Program gaji pertama", "First salary programme"], text: ["Buka undangan HR simulasi dan tentukan dana yang ingin kamu sisihkan.", "Open a simulated HR invitation and decide how much to set aside."], persona: "raka" },
} as const satisfies Record<string, { label: Translation; text: Translation; persona: Persona }>;

export const campusSessions = {
  housing: {
    label: ["Klinik kos mahasiswa", "Student housing clinic"],
    text: ["Bandingkan sewa kos dan waktu tempuh sebelum memilih hunian.", "Compare rent and travel time before choosing a room."],
  },
  alumni: {
    label: ["Kelas anggaran alumni", "Alumni budget workshop"],
    text: ["Gunakan biaya hunian dari kota untuk menyusun anggaran pertama.", "Use housing estimates from town to build a first budget."],
  },
} as const satisfies Record<string, { label: Translation; text: Translation }>;

export type CampusSession = keyof typeof campusSessions;

export const personas = {
  raka: { name: "Raka", initials: "R", description: ["Pekerja baru", "First jobber"], campaign: "commuter" },
  naya: { name: "Naya", initials: "N", description: ["Together Mode", "Together Mode"], campaign: "together" },
  dimas: { name: "Dimas", initials: "D", description: ["Kreator lepas", "Freelance creator"], campaign: "creator" },
} as const;

export function isPersona(value: string): value is Persona {
  return Object.hasOwn(personas, value);
}

export function isCampaign(value: string): value is keyof typeof campaigns {
  return Object.hasOwn(campaigns, value);
}

export const playbooks = {
  raka: { label: ["Mulai dari gaji pertama", "Start with your first salary"], detail: ["Catat pengeluaran rutin, sisihkan buffer, lalu coba satu setoran yang masih terjangkau.", "List recurring costs, keep a buffer, and try one affordable contribution."] },
  naya: { label: ["Menyusun target bersama", "Agree on a shared target"], detail: ["Sepakati target dan waktu. Tinjau kemampuan kontribusi masing-masing sebelum mengonfirmasi.", "Agree on a target and a timeline. Review your individual capacity before confirming." ] },
  dimas: { label: ["Rencanakan tiap penerimaan proyek", "Plan around each project payment"], detail: ["Kaji ulang nominal setelah proyek dibayar dan sesuaikan dengan kewajiban yang masih terbuka.", "Review your amount once the project pays and adjust for any outstanding obligations."] },
} as const;
