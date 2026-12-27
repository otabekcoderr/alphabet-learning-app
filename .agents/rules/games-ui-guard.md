---
trigger: glob
globs: "src/components/games/**, src/logic/*Train*.ts, src/logic/*Race*.ts, src/logic/*Game*.ts, src/logic/*Engine.ts"
---

# O‘yin UI va bolalar xavfsizligi himoyasi

- **Inline `<svg>` illyustratsiya yo‘q:** qahramon, poyezd, vagon, bekat va fonlar faqat `public/images/games/*.webp` orqali ko‘rsatiladi (`lucide-react` kichik tugma ikonkalari bundan mustasno).
- **`window.speechSynthesis` taqiqlangan:** faqat pre-generatsiya qilingan `/audio/*.mp3` yoki `/api/tts` ishlatiladi.
- **Bolalar ekranida reklama, to‘lov va jazo yo‘q:** qizil «X», salbiy buzzer, bosimli taymer, screen shake, «Yutqazding» / Game Over ekrani va PIN-siz ota-ona tugmalari taqiqlangan.
- **Mobil-first majburiy:** `100dvh` nol scroll, `360×740` da `overflow-x: 0`, barcha bolalar tugmalari `>= 56×56px`, gapirish paytida `No Split-Attention` va `prefers-reduced-motion` qo‘llab-quvvatlanadi.
- To‘liq qurish va validatsiya protokoli uchun `zukko-game-shell` skill’ini ishlat.
