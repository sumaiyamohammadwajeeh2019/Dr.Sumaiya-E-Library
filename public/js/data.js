// Edit this file to match your college.
const COLLEGE = "City Medical College";

const SUBJECTS = [
  { name: "Anatomy",            phase: "Phase 1", color: "#a93b47" },
  { name: "Physiology",         phase: "Phase 1", color: "#2f5d8c" },
  { name: "Biochemistry",       phase: "Phase 1", color: "#8a5a12" },
  { name: "Pharmacology",       phase: "Phase 2", color: "#6b4a8e" },
  { name: "Forensic Medicine",  phase: "Phase 2", color: "#47545c" },
  { name: "Pathology",          phase: "Phase 3", color: "#8c3a6b" },
  { name: "Microbiology",       phase: "Phase 3", color: "#3d4fa8" },
  { name: "Community Medicine", phase: "Phase 3", color: "#a8612a" },
  { name: "Medicine",           phase: "Phase 4", color: "#1f4a63" },
  { name: "Surgery",            phase: "Phase 4", color: "#9a4a20" },
  { name: "Obs and Gynae",      phase: "Phase 4", color: "#a03d63" },
  { name: "Dental Anatomy", phase: "Dental", color: "#7a4bb0" },
  { name: "Dental Materials", phase: "Dental", color: "#5a6275" },
  { name: "Oral Pathology", phase: "Dental", color: "#a13a5c" },
  { name: "Periodontology", phase: "Dental", color: "#b4513a" },
  { name: "Conservative Dentistry", phase: "Dental", color: "#2f66a8" },
  { name: "Prosthodontics", phase: "Dental", color: "#80559a" },
  { name: "Orthodontics", phase: "Dental", color: "#44569c" },
  { name: "Oral Surgery", phase: "Dental", color: "#933a3a" }
];

const TYPES = {
  book:     { label: "Book",          icon: "bi-book" },
  note:     { label: "Lecture note",  icon: "bi-journal-text" },
  video:    { label: "Video",         icon: "bi-play-btn" },
  question: { label: "Question bank", icon: "bi-patch-question" }
};

// Sample entries without files, copied into storage on the first server start.
const SAMPLES = [
  ["Upper limb dissection guide","book","Anatomy","Department of Anatomy"],
  ["Cardiac cycle explained","video","Physiology","Department of Physiology"],
  ["Carbohydrate metabolism","note","Biochemistry","Department of Biochemistry"],
  ["Autonomic drugs summary","note","Pharmacology","Department of Pharmacology"],
  ["Inflammation and repair","book","Pathology","Department of Pathology"],
  ["Bacteriology past questions","question","Microbiology","Exam cell"],
  ["Epidemiology basics","book","Community Medicine","Department of Community Medicine"],
  ["Suturing techniques","video","Surgery","Department of Surgery"],
  ["Human anatomy: thorax and abdomen","book","Anatomy","Sample entry"],
  ["Human physiology handbook","book","Physiology","Sample entry"],
  ["Medical biochemistry","book","Biochemistry","Sample entry"],
  ["General pharmacology","book","Pharmacology","Sample entry"],
  ["Forensic medicine and toxicology","book","Forensic Medicine","Sample entry"],
  ["Systemic pathology","book","Pathology","Sample entry"],
  ["Medical microbiology","book","Microbiology","Sample entry"],
  ["Clinical medicine","book","Medicine","Sample entry"],
  ["Principles of surgery","book","Surgery","Sample entry"],
  ["Obstetrics and gynaecology","book","Obs and Gynae","Sample entry"],
  ["Tooth morphology","book","Dental Anatomy","Sample entry"],
  ["Science of dental materials","book","Dental Materials","Sample entry"],
  ["Oral pathology atlas","book","Oral Pathology","Sample entry"],
  ["Periodontal therapy","book","Periodontology","Sample entry"],
  ["Operative dentistry","book","Conservative Dentistry","Sample entry"],
  ["Complete denture prosthodontics","book","Prosthodontics","Sample entry"],
  ["Orthodontics: principles","book","Orthodontics","Sample entry"],
  ["Oral surgery handbook","book","Oral Surgery","Sample entry"]
].map(([title, type, subject, author], i) =>
  ({ id: "s" + i, title, type, subject, author, added: Date.UTC(2026, 11, 20, -i) }));

if (typeof module !== "undefined") module.exports = { SUBJECTS, TYPES, SAMPLES };
