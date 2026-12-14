/* ==========================================================================
 * TULISAN
 * --------------------------------------------------------------------------
 * Abstrak di bawah disalin kata per kata dari preprint aslinya — tidak
 * diringkas dan tidak ditulis ulang.
 *
 * Untuk makalah akademik, halamannya menampilkan abstrak, kata kunci, dan
 * metadata, lalu menautkan PDF penuhnya. Menyalin 9.444 kata beserta sitasi
 * dalam teks dan daftar pustaka ke dalam array paragraf akan merusak keduanya,
 * dan transkripsi makalah yang berantakan lebih buruk daripada tidak ada.
 * ========================================================================== */

export type EssayField =
    | "Psychology"
    | "Social Science"
    | "Humanities"
    | "Language"
    | "Communication"
    | "Business"
    | "Science"
    | "Engineering";

export interface Essay {
    /** Dipakai sebagai URL: /writing/<slug>. */
    slug: string;
    /** Jenis tulisan di pojok sampul, mis. "Case study" atau "Preprint · v1". */
    label?: string;
    title: string;
    /** Sub-judul di sampul, kalau ada. */
    subtitle?: string;
    year: string;
    field: EssayField;
    /** Satu kalimat untuk daftar di beranda. */
    summary: string;
    readingTime: string;
    /**
     * Isi, satu string per paragraf.
     *   "## Teks"  → subjudul
     *   "> Teks"   → kutipan blok
     */
    body: string[];
    /** Halaman-halaman pertama naskah penuhnya, kata per kata: yang tercetak di buku pada dunia 3D. */
    inside?: string[];
    /** Status terbit, mis. "Preprint — not peer reviewed". */
    publishedIn?: string;
    /** Kata kunci resmi makalah. */
    keywords?: string[];
    /** PDF lengkap di /public. */
    pdfUrl?: string;
    /** ORCID penulis, kalau makalahnya mencantumkan. */
    orcid?: string;
}

export const yourEssays: Essay[] = [
    {
        slug: "lora-emergency-alert-system",
        label: "Case study",
        title: "LoRaWAN-Based Emergency Alert System for the Elderly",
        subtitle: "with Fall Detection and an Emergency Button",
        year: "2026",
        field: "Engineering",
        summary: "A wearable that detects falls on its own, with an emergency button, and alerts the staff of an elderly care home over LoRa.",
        readingTime: "11 min",
        publishedIn: "Undergraduate thesis · Informatics Engineering, Universitas Komputer Indonesia · 2026",
        keywords: [
            "LoRa",
            "Fall detection",
            "ESP32",
            "MPU6050",
            "PHP and MySQL",
            "Action research",
        ],
        pdfUrl: "/lora-emergency-alert-case-study.pdf",
        // Only the opening is shown on the page; the full text is in the PDF (and in git history).
        inside: [
            "This is the project I built for my undergraduate thesis. It’s a small wearable that an elderly person clips to their waist. If they fall, the device picks it up on its own. If they need help for another reason, they can press a button. Either way, a receiver in the caretakers’ room starts beeping, and the event shows up on a web page the staff can open on their phones.",
            "## Background",
            "Panti Sosial Fakku Raqabah in Bandung has been caring for elderly people who have nobody else to look after them since 1986. At the time of this project it had 32 residents and 9 staff, and the residents live in separate rooms around the building. With that ratio, the staff can’t keep an eye on everyone all the time.",
            "Falls are the most common accident among older people. Muscles get weaker, balance and eyesight get worse, and reactions slow down, so a slip that a younger person would recover from can end in a fracture or a head injury. It gets much worse when nobody knows it happened, especially if the person can’t get up or call for help.",
            "That had already happened at the home. One of the caretakers told me about a resident who fell inside the building while the staff were in another area. Nobody noticed right away, so help came late. The home had no device for this kind of situation. A resident who needed help had to call out, or wait until someone came by.",
            "So I set two goals for the project. The first was to detect falls automatically and get the alert to the staff without anyone having to do anything. The second was to give residents a button so they could ask for help themselves, even when they hadn’t fallen.",
            "## Related work",
            "Before building anything, I looked at similar projects. Most of them solved one part of the problem: some detected falls, some sent data over LoRa, some had a web dashboard. I didn’t find one that put fall detection, an emergency button, LoRa and a dashboard into a single wearable, so that became the gap this project tries to fill.",
            "## How the system works",
            "There are three pieces of hardware and one web page.",
            "Wearable. The wearable is designed like a small walkie-talkie with a clip on the back, so it can go on a belt or a waistband. All of the fall detection runs on the device, so it doesn’t need Wi-Fi or a phone to work.",
            "Receiver. The receiver stays in the caretakers’ room and runs off a 5 V adapter, so battery life isn’t a concern there. When a packet arrives, it reads it, sounds the buzzer and passes the event on to the server through the home’s existing Wi-Fi. I put the internet connection on the receiver on purpose, so the battery-powered wearable only has to handle the low-power radio.",
            "Server. The server is a small VPS (1 vCPU, 1 GB RAM, 60 GB SSD) running Ubuntu, Apache, PHP and MySQL. The receiver sends each event with an HTTP POST to a PHP script, api.php, which saves it in a table called tb_riwayat. The dashboard reads from the same table. Because it’s on a VPS, the history is still there when my laptop is off, and the staff can open it from outside the home.",
            "## The components",
            "Here is every part I used and what it does. The first six are in the wearable. The receiver has its own RFM95W, plus an ESP32 DevKit and a buzzer.",
            "ESP32-C3 microcontroller. This is the brain of the wearable. It reads the MPU6050, works out the magnitude, checks the button, and builds and sends the packet through the LoRa module. I chose it because the board is tiny, uses little power and already has the I²C and SPI buses that the sensor and the radio need. The chip has a single RISC-V core with Wi-Fi and Bluetooth LE built in, although the wearable doesn’t use either of them.",
            "MPU6050 motion sensor. A small module with an accelerometer and a gyroscope, both measuring along three axes (X, Y and Z). The accelerometer also picks up gravity, which is why it reads about 9.8 m/s² when the device is still. It can measure up to ±16 g, so even a hard impact stays within its range. I picked it because it’s small, cheap and used in a lot of fall detection research. For now I only use the accelerometer. Bringing in the gyroscope is on my list of improvements.",
            "Push button, the emergency button. A plain switch that closes the circuit while it’s held down, which the ESP32-C3 reads as a press. Pressing it sends a help request right away, without waiting for fall detection, which covers emergencies that aren’t falls, like suddenly feeling unwell. In the case design it’s big, red and on the front, so it’s easy to find. Mechanical buttons also bounce a little, and that has to be handled so one press isn’t counted as several.",
            "RFM95W LoRa radio module. The ESP32 has no LoRa radio of its own, so this module adds one. It’s built around Semtech’s SX1276 chip, which uses spread-spectrum modulation, so a packet can still get through when the signal is weaker than the background noise. I use the 900 MHz version, set to 922 MHz, with an external antenna. The receiver has the same module, and both sides have to use the same spreading factor, bandwidth and sync word, or they can’t hear each other.",
        ],
        body: [
            "This is the project I built for my undergraduate thesis. It’s a small wearable that an elderly person clips to their waist. If they fall, the device picks it up on its own. If they need help for another reason, they can press a button. Either way, a receiver in the caretakers’ room starts beeping, and the event shows up on a web page the staff can open on their phones.",
        ],
    },
    {
        slug: "privacy-as-boundary-and-pretext",
        label: "Preprint · v1",
        title: "Privacy as Boundary and Pretext in Concealing Parallel Relationships",
        subtitle:
            "A reflective essay drawn from five conversations about digitally mediated relationships",
        year: "2026",
        field: "Social Science",
        summary:
            "How people account for a door they have closed, and why two opposite explanations turn out to make the same move.",
        readingTime: "47 min",
        publishedIn: "Preprint · Independent work, not peer reviewed · Version 1",
        orcid: "0009-0006-4120-866X",
        keywords: [
            "Information control",
            "Concealment of parallel relationships",
            "Communication privacy management",
            "Liquid relationships",
            "Computer-mediated communication",
        ],
        pdfUrl: "/privacy-as-boundary-and-pretext.pdf",
        inside: [
            "## Abstract",
            "This essay draws on five conversations the author had with people who had been through serious conflict in relationships conducted largely through digital media. It is not a study. The conversations were not recorded and no notes were kept, so what follows is the author’s recollection written up afterwards, and no direct quotation appears anywhere. What is examined is not having more than one partner but keeping it hidden: controlling the story, closing off access to information, and leaving the emotional work to the person being deceived. Three of the five described doing the hiding, two described being on the receiving end. Read side by side, the accounts repeat five things, from trust being built to trust breaking down. Only one ordering claim is made: concealment follows trust rather than preceding it. The central observation concerns how people explain a door they have closed. One called their use of privacy a wall they knew stopped questions; another called it a long-standing habit whose concealing effect they had not noticed. The essay cannot say which account is accurate, since its own argument is that people in this position shape their stories. It argues instead that both make the same move: they turn attention away from responsibility, one by claiming injury, the other by claiming unawareness.",
            "## Introduction",
            "The way people conduct relationships has changed a great deal over the past few decades. Relationships today feel more fluid: easier to begin, easier to end, and often without binding commitment. The sociologist Zygmunt Bauman (2003) called this condition liquid love, meaning a state in which human bonds become loose and easily assembled and taken apart. The shift has been thorough enough that many people no longer find it strange.",
            "Within that atmosphere one pattern stands out: conducting more than one relationship at the same time. This essay calls it a parallel relationship. It should be clear from the start what is being examined and what is not. Where everyone involved knows and agrees, that falls outside this discussion. What is discussed here is the situation in which one party does not know, and that not-knowing is deliberately maintained. Nor does this essay claim the pattern is becoming more common. Five cases are far too few to measure anything of that kind. All that can be done is to look at how the pattern works when it appears.",
            "This is where digital space comes in. Through instant messaging and social media, a person can separate communication channels, control when they reply, and give different versions of a story to different people. Such a space is called CMC, short for Computer-Mediated Communication, meaning communication that takes place through digital technology such as chat applications and social media (Walther & Parks, 2002).",
            "The justification that appeared most often in these accounts is a word that sounds entirely reasonable: privacy. Once a partner begins asking further questions, the answer “that is my privacy” is enough to stop them. Privacy, which ought to be a healthy right, becomes a door that has been closed. What is interesting, and this is what the essay contributes, is how people explained that door afterwards. Some explained it as a choice; one explained it as a habit they had not been aware of. This essay cannot establish which explanation is true. But both explanations turn out to do the same work, and that is precisely where the observation lies.",
            "One sentence about the title belongs here, so that it is not misread. The title calls privacy a boundary and a pretext. What that names is two things the word can do, as set out in Section 2.2, not two kinds of people who can be told apart. This essay in fact declines to sort people that way, and the reason is given in Section 4.3.",
        ],
        body: [
            "## Abstract",
            "This essay draws on five conversations the author had with people who had been through serious conflict in relationships conducted largely through digital media. It is not a study. The conversations were not recorded and no notes were kept, so what follows is the author's recollection written up afterwards, and no direct quotation appears anywhere. What is examined is not having more than one partner but keeping it hidden: controlling the story, closing off access to information, and leaving the emotional work to the person being deceived. Three of the five described doing the hiding, two described being on the receiving end. Read side by side, the accounts repeat five things, from trust being built to trust breaking down. Only one ordering claim is made: concealment follows trust rather than preceding it.",
            "The central observation concerns how people explain a door they have closed. One called their use of privacy a wall they knew stopped questions; another called it a long-standing habit whose concealing effect they had not noticed. The essay cannot say which account is accurate, since its own argument is that people in this position shape their stories. It argues instead that both make the same move: they turn attention away from responsibility, one by claiming injury, the other by claiming unawareness.",
            "## Reading the full text",
            "The complete preprint runs to twenty-one pages and includes the method, the five recurring stages, the limits of applying communication privacy management in an Indonesian setting, and a full reference list. It is linked below.",
        ],
    },
];

/* -------------------------------------------------------------------------- */

/** Terbaru lebih dulu. */
export const essaysByYear = [...yourEssays].sort((a, b) => Number(b.year) - Number(a.year));
