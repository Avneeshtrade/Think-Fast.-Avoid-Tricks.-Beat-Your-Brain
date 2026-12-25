import type { Difficulty } from './types';

/**
 * Exams and subjects a player can test themselves on.
 *
 * To add one, add a line to the right group below: id | short name | full name | country | section; section; …
 * - The id is stored with every question and round, so never change or reuse it.
 * - The sections tell Gemini what to write about and give the player a score per section.
 * Nothing else has to change: the picker, the Admin page and the server all read this list.
 *
 * This folder has a copy in the other project (frontend / server). Update BOTH copies.
 */

export type ExamGroup =
  | 'cs'
  | 'engineering'
  | 'medical'
  | 'management'
  | 'law'
  | 'university'
  | 'research'
  | 'government'
  | 'banking'
  | 'defence'
  | 'teaching'
  | 'finance'
  | 'it'
  | 'language'
  | 'school'
  | 'citizenship';

export const EXAM_GROUP_LABELS: Record<ExamGroup, string> = {
  cs: 'Computer Science subjects',
  engineering: 'Engineering & architecture entrance',
  medical: 'Medical & nursing',
  management: 'MBA & management entrance',
  law: 'Law',
  university: 'University entrance',
  research: 'Postgraduate & research',
  government: 'Civil services & government jobs',
  banking: 'Banking & insurance jobs',
  defence: 'Defence & police',
  teaching: 'Teaching',
  finance: 'Accounting, finance & professional',
  it: 'IT certifications',
  language: 'Language tests',
  school: 'School exams & olympiads',
  citizenship: 'Citizenship & driving theory',
};

export const EXAM_GROUPS = Object.keys(EXAM_GROUP_LABELS) as ExamGroup[];

export interface Exam {
  id: string;
  name: string;
  fullName: string;
  /** Country or region; "International" when it is taken worldwide. */
  country: string;
  group: ExamGroup;
  sections: readonly string[];
}

export const EXAM_RULES = {
  questionsPerTest: 10,
  /** Exam questions need working out, so they get more time than brain teasers. */
  secondsPerQuestion: 60,
  /** Time to read the explanation before the next question (ms). */
  feedbackDelayMs: 9000,
  /** Readiness is judged on the average of this many most recent tests. */
  recentTests: 5,
  readyAt: 75,
  closeAt: 50,
} as const;

export type Readiness = 'ready' | 'close' | 'not_yet';

/** A practice estimate from the average accuracy (%), not an official cutoff. */
export function examReadiness(averageAccuracy: number): Readiness {
  if (averageAccuracy >= EXAM_RULES.readyAt) return 'ready';
  return averageAccuracy >= EXAM_RULES.closeAt ? 'close' : 'not_yet';
}

/** Easier questions first, like a normal round. */
export const EXAM_DIFFICULTY: Difficulty = 'medium';

const CATALOGUE: Record<ExamGroup, string> = {
  cs: `
    cs-fundamentals | Computer Fundamentals | Computer Fundamentals | International | Hardware; Software; Number systems; Memory and storage; Input and output
    cs-c | C Programming | Programming in C | International | Syntax and types; Pointers; Arrays and strings; Functions; Memory management
    cs-cpp | C++ | Programming in C++ | International | Classes and objects; Inheritance and polymorphism; Templates and STL; Memory management; Operators
    cs-java | Java | Programming in Java | International | Core syntax; Object-oriented Java; Collections; Exceptions; Threads
    cs-python | Python | Programming in Python | International | Syntax and types; Lists and dictionaries; Functions; Classes; Predicting output
    cs-javascript | JavaScript | Programming in JavaScript | International | Types and coercion; Functions and scope; Asynchronous code; Arrays and objects; The DOM
    cs-oop | Object-Oriented Programming | Object-Oriented Programming | International | Encapsulation; Inheritance; Polymorphism; Abstraction; Design principles
    cs-dsa | Data Structures | Data Structures | International | Arrays and linked lists; Stacks and queues; Trees; Graphs; Hashing
    cs-algorithms | Algorithms | Design and Analysis of Algorithms | International | Complexity analysis; Sorting and searching; Greedy algorithms; Dynamic programming; Graph algorithms
    cs-os | Operating Systems | Operating Systems | International | Processes and threads; CPU scheduling; Deadlocks; Memory management; File systems
    cs-dbms | Database Systems | Database Management Systems | International | Relational model; SQL; Normalization; Transactions; Indexing
    cs-sql | SQL | Structured Query Language | International | Selecting and filtering; Joins; Grouping; Subqueries; Constraints
    cs-networks | Computer Networks | Computer Networks | International | OSI and TCP/IP models; IP addressing; Routing; Transport layer; Application protocols
    cs-coa | Computer Architecture | Computer Organization and Architecture | International | Instruction sets; Pipelining; Cache memory; Number representation; Input and output
    cs-digital | Digital Logic | Digital Logic Design | International | Boolean algebra; Logic gates; Combinational circuits; Sequential circuits; Number systems
    cs-toc | Theory of Computation | Theory of Computation | International | Finite automata; Regular languages; Context-free grammars; Turing machines; Decidability
    cs-compilers | Compiler Design | Compiler Design | International | Lexical analysis; Parsing; Syntax-directed translation; Code generation; Optimization
    cs-discrete | Discrete Mathematics | Discrete Mathematics | International | Logic; Sets and relations; Combinatorics; Graph theory; Recurrences
    cs-se | Software Engineering | Software Engineering | International | Development models; Requirements; Design patterns; Testing; Project management
    cs-web | Web Development | Web Development | International | HTML; CSS; JavaScript; HTTP and APIs; Web security
    cs-ai | Artificial Intelligence | Artificial Intelligence | International | Search algorithms; Knowledge representation; Reasoning under uncertainty; Game playing; Planning
    cs-ml | Machine Learning | Machine Learning | International | Supervised learning; Unsupervised learning; Model evaluation; Neural networks; Overfitting and regularization
    cs-data-science | Data Science | Data Science | International | Statistics; Data cleaning; Visualization; Probability; Regression
    cs-security | Cyber Security | Cyber Security Concepts | International | Cryptography; Network security; Common attacks and defences; Access control; Security principles
    cs-cloud | Cloud Computing | Cloud Computing | International | Service models; Virtualization; Containers; Storage; Scalability
    cs-graphics | Computer Graphics | Computer Graphics | International | Transformations; Line and circle drawing; Clipping; Colour models; Projections
    cs-distributed | Distributed Systems | Distributed Systems | International | Consistency; Consensus; Clocks and ordering; Replication; Fault tolerance
    cs-git | Git & DevOps | Git, Linux and DevOps | International | Git; Linux commands; CI/CD; Containers; Monitoring`,
  engineering: `
    jee-main | JEE Main | Joint Entrance Examination (Main) | India | Physics; Chemistry; Mathematics
    jee-advanced | JEE Advanced | Joint Entrance Examination (Advanced) | India | Physics; Chemistry; Mathematics
    bitsat | BITSAT | BITS Admission Test | India | Physics; Chemistry; Mathematics; English Proficiency; Logical Reasoning
    viteee | VITEEE | VIT Engineering Entrance Examination | India | Physics; Chemistry; Mathematics; English; Aptitude
    srmjeee | SRMJEEE | SRM Joint Engineering Entrance Examination | India | Physics; Chemistry; Mathematics; English; Aptitude
    mht-cet | MHT CET | Maharashtra Common Entrance Test | India | Physics; Chemistry; Mathematics; Biology
    kcet | KCET | Karnataka Common Entrance Test | India | Physics; Chemistry; Mathematics; Biology
    comedk | COMEDK UGET | COMEDK Undergraduate Entrance Test | India | Physics; Chemistry; Mathematics
    wbjee | WBJEE | West Bengal Joint Entrance Examination | India | Physics; Chemistry; Mathematics
    ap-eapcet | AP EAPCET | Andhra Pradesh Engineering, Agriculture and Pharmacy Common Entrance Test | India | Physics; Chemistry; Mathematics; Biology
    tg-eapcet | TG EAPCET | Telangana Engineering, Agriculture and Pharmacy Common Entrance Test | India | Physics; Chemistry; Mathematics; Biology
    keam | KEAM | Kerala Engineering Architecture Medical | India | Physics; Chemistry; Mathematics
    gujcet | GUJCET | Gujarat Common Entrance Test | India | Physics; Chemistry; Mathematics; Biology
    nata | NATA | National Aptitude Test in Architecture | India | Visual Reasoning; Logical Reasoning; Numerical Ability; Design Awareness; Architecture Awareness
    uceed | UCEED | Undergraduate Common Entrance Examination for Design | India | Visual Reasoning; Design Awareness; Logical Reasoning; Language; Observation
    nift | NIFT Entrance | National Institute of Fashion Technology Entrance | India | Quantitative Ability; English; Analytical Ability; Communication Ability; Design Awareness
    esat | ESAT | Engineering and Science Admissions Test | United Kingdom | Mathematics; Physics; Chemistry; Biology
    tmua | TMUA | Test of Mathematics for University Admission | United Kingdom | Mathematical Thinking; Mathematical Reasoning
    step | STEP | Sixth Term Examination Paper in Mathematics | United Kingdom | Pure Mathematics; Mechanics; Probability and Statistics
    ecat | ECAT | Engineering College Admission Test | Pakistan | Physics; Mathematics; English; Chemistry; Computer Science
    ioe-nepal | IOE Entrance | Institute of Engineering Entrance Examination | Nepal | Mathematics; Physics; Chemistry; English
    buet | BUET Admission | BUET Undergraduate Admission Test | Bangladesh | Physics; Chemistry; Mathematics
    fe-exam | FE Exam | Fundamentals of Engineering | United States | Mathematics; Statics; Thermodynamics; Fluid Mechanics; Electrical Circuits
    pe-exam | PE Exam | Principles and Practice of Engineering | United States | Structural; Water Resources; Geotechnical; Transportation; Construction`,
  medical: `
    neet-ug | NEET UG | National Eligibility cum Entrance Test (UG) | India | Physics; Chemistry; Botany; Zoology
    neet-pg | NEET PG | National Eligibility cum Entrance Test (PG) | India | Anatomy; Physiology; Pathology; Pharmacology; Medicine; Surgery
    neet-mds | NEET MDS | National Eligibility cum Entrance Test (MDS) | India | Dental Anatomy; Oral Pathology; Dental Materials; Orthodontics; General Medicine
    ini-cet | INI CET | Institute of National Importance Combined Entrance Test | India | Anatomy; Physiology; Pathology; Medicine; Surgery; Obstetrics and Gynaecology
    fmge | FMGE | Foreign Medical Graduate Examination | India | Anatomy; Pathology; Medicine; Surgery; Community Medicine
    gpat | GPAT | Graduate Pharmacy Aptitude Test | India | Pharmaceutics; Pharmacology; Pharmaceutical Chemistry; Pharmacognosy; Pharmaceutical Analysis
    aiims-norcet | NORCET | Nursing Officer Recruitment Common Eligibility Test | India | Medical-Surgical Nursing; Child Health Nursing; Community Health Nursing; Obstetric Nursing; Aptitude
    mdcat | MDCAT | Medical and Dental College Admission Test | Pakistan | Biology; Chemistry; Physics; English; Logical Reasoning
    mbbs-bd | MBBS Admission | Medical College Admission Test | Bangladesh | Biology; Chemistry; Physics; English; General Knowledge
    cee-nepal | MECEE | Medical Education Common Entrance Examination | Nepal | Zoology; Botany; Chemistry; Physics; Mental Agility
    mcat | MCAT | Medical College Admission Test | United States and Canada | Biology and Biochemistry; Chemistry and Physics; Psychology and Sociology; Critical Analysis and Reasoning
    usmle-1 | USMLE Step 1 | United States Medical Licensing Examination Step 1 | United States | Anatomy; Physiology; Pathology; Pharmacology; Microbiology
    usmle-2 | USMLE Step 2 CK | United States Medical Licensing Examination Step 2 CK | United States | Internal Medicine; Surgery; Pediatrics; Obstetrics and Gynecology; Psychiatry
    dat | DAT | Dental Admission Test | United States | Biology; General Chemistry; Organic Chemistry; Quantitative Reasoning
    oat | OAT | Optometry Admission Test | United States | Biology; Chemistry; Physics; Quantitative Reasoning
    nclex-rn | NCLEX-RN | National Council Licensure Examination for Registered Nurses | United States and Canada | Safe and Effective Care; Health Promotion; Psychosocial Integrity; Physiological Integrity; Pharmacology
    nclex-pn | NCLEX-PN | National Council Licensure Examination for Practical Nurses | United States | Coordinated Care; Safety and Infection Control; Health Promotion; Basic Care; Pharmacology
    teas | ATI TEAS | Test of Essential Academic Skills | United States | Reading; Mathematics; Science; English and Language Usage
    naplex | NAPLEX | North American Pharmacist Licensure Examination | United States | Pharmacotherapy; Calculations; Compounding; Drug Interactions; Patient Safety
    ucat | UCAT | University Clinical Aptitude Test | United Kingdom, Australia and New Zealand | Verbal Reasoning; Decision Making; Quantitative Reasoning; Situational Judgement
    plab | PLAB 1 | Professional and Linguistic Assessments Board Test Part 1 | United Kingdom | Medicine; Surgery; Paediatrics; Psychiatry; Medical Ethics
    gamsat | GAMSAT | Graduate Medical School Admissions Test | Australia, Ireland and United Kingdom | Humanities and Social Sciences; Biological Sciences; Chemistry; Physics
    amc-mcq | AMC MCQ | Australian Medical Council MCQ Examination | Australia | Adult Medicine; Surgery; Child Health; Women's Health; Mental Health
    imat | IMAT | International Medical Admissions Test | Italy | Reading and Knowledge; Logical Reasoning; Biology; Chemistry; Physics and Mathematics
    mir | MIR | Médico Interno Residente | Spain | Internal Medicine; Surgery; Paediatrics; Obstetrics and Gynaecology; Epidemiology
    tms-germany | TMS | Test für Medizinische Studiengänge | Germany | Basic Scientific Understanding; Quantitative Problems; Text Comprehension; Diagrams and Tables
    dha | DHA Exam | Dubai Health Authority Licensing Examination | United Arab Emirates | Medicine; Nursing Care; Pharmacology; Patient Safety; Ethics`,
  management: `
    cat | CAT | Common Admission Test | India | Verbal Ability and Reading Comprehension; Data Interpretation and Logical Reasoning; Quantitative Ability
    xat | XAT | Xavier Aptitude Test | India | Verbal and Logical Ability; Decision Making; Quantitative Ability; General Knowledge
    snap | SNAP | Symbiosis National Aptitude Test | India | General English; Analytical and Logical Reasoning; Quantitative Ability
    nmat | NMAT | NMAT by GMAC | India | Language Skills; Quantitative Skills; Logical Reasoning
    cmat | CMAT | Common Management Admission Test | India | Quantitative Techniques; Logical Reasoning; Language Comprehension; General Awareness; Innovation and Entrepreneurship
    mat | MAT | Management Aptitude Test | India | Language Comprehension; Mathematical Skills; Data Analysis; Intelligence and Critical Reasoning; Business Environment
    mah-mba-cet | MAH MBA CET | Maharashtra MBA/MMS Common Entrance Test | India | Logical Reasoning; Abstract Reasoning; Quantitative Aptitude; Verbal Ability
    ipmat | IPMAT | Integrated Programme in Management Aptitude Test | India | Quantitative Ability; Verbal Ability
    nchm-jee | NCHM JEE | National Council for Hotel Management JEE | India | Numerical Ability; Reasoning; General Knowledge; English; Service Aptitude
    gmat | GMAT | Graduate Management Admission Test | International | Quantitative Reasoning; Verbal Reasoning; Data Insights
    executive-assessment | Executive Assessment | GMAC Executive Assessment | International | Integrated Reasoning; Verbal Reasoning; Quantitative Reasoning`,
  law: `
    clat | CLAT UG | Common Law Admission Test (UG) | India | English Language; General Knowledge; Legal Reasoning; Logical Reasoning; Quantitative Techniques
    clat-pg | CLAT PG | Common Law Admission Test (PG) | India | Constitutional Law; Contract Law; Criminal Law; Torts; Jurisprudence
    ailet | AILET | All India Law Entrance Test | India | English Language; General Knowledge; Logical Reasoning
    aibe | AIBE | All India Bar Examination | India | Constitutional Law; Criminal Law; Civil Procedure; Evidence; Family Law
    mh-cet-law | MH CET Law | Maharashtra Law Common Entrance Test | India | Legal Aptitude; General Knowledge; Logical Reasoning; English
    lsat | LSAT | Law School Admission Test | United States and Canada | Logical Reasoning; Reading Comprehension
    mbe | US Bar (MBE) | Multistate Bar Examination | United States | Constitutional Law; Contracts; Criminal Law and Procedure; Evidence; Real Property; Torts
    mpre | MPRE | Multistate Professional Responsibility Examination | United States | Client Confidentiality; Conflicts of Interest; Lawyer-Client Relationship; Competence; Advocacy
    lnat | LNAT | Law National Aptitude Test | United Kingdom | Comprehension; Interpretation; Deduction; Argument Analysis
    sqe1 | SQE1 | Solicitors Qualifying Examination 1 | United Kingdom | Business Law; Dispute Resolution; Contract; Tort; Criminal Law; Property
    oab | OAB | Exame de Ordem Unificado | Brazil | Professional Ethics; Constitutional Law; Civil Law; Criminal Law; Labour Law
    lat-pakistan | LAT | Law Admission Test | Pakistan | English; General Knowledge; Islamic Studies; Pakistan Studies; Mathematics`,
  university: `
    cuet-ug | CUET UG | Common University Entrance Test (UG) | India | English; General Aptitude; Mathematics; Physics; Economics; History
    sat | SAT | SAT | United States and International | Reading and Writing; Algebra; Advanced Math; Problem Solving and Data Analysis; Geometry and Trigonometry
    act | ACT | ACT | United States | English; Mathematics; Reading; Science
    psat | PSAT/NMSQT | Preliminary SAT | United States | Reading and Writing; Algebra; Advanced Math; Problem Solving and Data Analysis
    clt | CLT | Classic Learning Test | United States | Verbal Reasoning; Grammar and Writing; Quantitative Reasoning
    ap-calculus | AP Calculus | Advanced Placement Calculus | United States | Limits; Derivatives; Integrals; Differential Equations
    ap-physics | AP Physics 1 | Advanced Placement Physics 1 | United States | Kinematics; Forces; Energy; Momentum; Rotation
    ap-chemistry | AP Chemistry | Advanced Placement Chemistry | United States | Atomic Structure; Bonding; Reactions; Thermodynamics; Equilibrium
    ap-biology | AP Biology | Advanced Placement Biology | United States | Cells; Genetics; Evolution; Ecology; Energetics
    ap-csa | AP Computer Science A | Advanced Placement Computer Science A | United States | Java Basics; Selection and Iteration; Classes; Arrays and Lists; Recursion
    clep | CLEP | College-Level Examination Program | United States | College Mathematics; Composition; Biology; History; Psychology
    a-level | A Levels | GCE Advanced Level | United Kingdom and International | Mathematics; Physics; Chemistry; Biology; Economics
    ib-dp | IB Diploma | International Baccalaureate Diploma Programme | International | Mathematics; Physics; Chemistry; Biology; Economics
    scottish-highers | Scottish Highers | SQA Highers | United Kingdom | Mathematics; English; Physics; Chemistry; Biology
    leaving-cert | Leaving Certificate | Irish Leaving Certificate | Ireland | Mathematics; English; Biology; Chemistry; Geography
    abitur | Abitur | Abitur | Germany | Mathematics; German; Physics; Biology; History
    testas | TestAS | Test for Academic Studies | Germany | Quantitative Problems; Relationships; Figure Patterns; Number Series
    baccalaureat | Baccalauréat | Baccalauréat général | France | Mathematics; Philosophy; Physics and Chemistry; Life Sciences; History and Geography
    ebau | PAU | Prueba de Acceso a la Universidad | Spain | Spanish Language; History of Spain; Mathematics; Physics; Biology
    tolc | TOLC | Test OnLine CISIA | Italy | Mathematics; Logic; Science; Verbal Comprehension
    matura-pl | Matura | Egzamin maturalny | Poland | Mathematics; Polish; English; Physics; Biology
    hogskoleprovet | Högskoleprovet | Swedish Scholastic Aptitude Test | Sweden | Vocabulary; Reading Comprehension; Mathematical Problem Solving; Diagrams and Tables
    panhellenic | Panhellenic Exams | Panhellenic Examinations | Greece | Mathematics; Modern Greek; Physics; Chemistry; Biology
    ege | EGE | Unified State Exam | Russia | Mathematics; Russian; Physics; Chemistry; Biology
    nmt-ukraine | NMT | National Multi-subject Test | Ukraine | Ukrainian Language; Mathematics; History of Ukraine; Biology
    yks | YKS | Yükseköğretim Kurumları Sınavı | Türkiye | Turkish; Mathematics; Physics; Chemistry; Biology; History
    konkur | Konkur | Iranian University Entrance Exam | Iran | Mathematics; Physics; Chemistry; Biology
    psychometric-il | Psychometric (PET) | Psychometric Entrance Test | Israel | Verbal Reasoning; Quantitative Reasoning; English
    qudurat | Qudurat (GAT) | General Aptitude Test | Saudi Arabia | Verbal; Quantitative
    tahsili | Tahsili | Scholastic Achievement Admission Test | Saudi Arabia | Mathematics; Physics; Chemistry; Biology
    thanaweya | Thanaweya Amma | General Secondary Certificate | Egypt | Arabic; Mathematics; Physics; Chemistry; Biology
    gaokao | Gaokao (高考) | National College Entrance Examination | China | Mathematics; Chinese; English; Physics; Chemistry; Biology
    hkdse | HKDSE | Hong Kong Diploma of Secondary Education | Hong Kong | Mathematics; English Language; Physics; Chemistry; Biology; Economics
    gsat-tw | GSAT (學測) | General Scholastic Ability Test | Taiwan | Chinese; English; Mathematics; Natural Sciences; Social Studies
    csat-kr | Suneung (수능) | College Scholastic Ability Test | South Korea | Korean; Mathematics; English; Science; Social Studies
    kyotsu | Common Test (共通テスト) | Common Test for University Admissions | Japan | Mathematics; Physics; Chemistry; English; Japanese; World History
    eju | EJU | Examination for Japanese University Admission | Japan | Mathematics; Physics; Chemistry; Biology; Japan and the World
    thpt-vn | THPT Exam | National High School Graduation Examination | Vietnam | Mathematics; Vietnamese Literature; Physics; Chemistry; English
    tcas | TGAT/TPAT | Thai General and Professional Aptitude Tests | Thailand | Critical Thinking; English Communication; Aptitude; Future Workforce Competency
    utbk | UTBK-SNBT | Ujian Tulis Berbasis Komputer | Indonesia | General Reasoning; Quantitative Knowledge; Indonesian Literacy; English Literacy; Mathematical Reasoning
    stpm | STPM | Malaysian Higher School Certificate | Malaysia | Mathematics; Physics; Chemistry; Biology; Economics
    upcat | UPCAT | University of the Philippines College Admission Test | Philippines | Language Proficiency; Reading Comprehension; Mathematics; Science
    al-srilanka | A/L Sri Lanka | GCE Advanced Level (Sri Lanka) | Sri Lanka | Combined Mathematics; Physics; Chemistry; Biology; Economics
    hsc-bd | HSC | Higher Secondary Certificate | Bangladesh | Physics; Chemistry; Mathematics; Biology; English
    nat-pakistan | NAT | National Aptitude Test (NTS) | Pakistan | Verbal; Quantitative; Analytical; Subject Knowledge
    atar-hsc | HSC (NSW) | Higher School Certificate | Australia | Mathematics; English; Physics; Chemistry; Biology
    vce | VCE | Victorian Certificate of Education | Australia | Mathematics; English; Physics; Chemistry; Biology
    ncea-3 | NCEA Level 3 | National Certificate of Educational Achievement | New Zealand | Calculus; Statistics; Physics; Chemistry; Biology
    enem | ENEM | Exame Nacional do Ensino Médio | Brazil | Languages; Human Sciences; Natural Sciences; Mathematics
    fuvest | FUVEST | Vestibular da USP | Brazil | Portuguese; Mathematics; Physics; Chemistry; Biology; History
    exani-2 | EXANI-II | Examen Nacional de Ingreso | Mexico | Mathematical Thinking; Reading Comprehension; Indirect Writing; Specific Knowledge
    saber-11 | Saber 11 | Examen Saber 11 | Colombia | Mathematics; Critical Reading; Natural Sciences; Social Studies; English
    paes | PAES | Prueba de Acceso a la Educación Superior | Chile | Reading; Mathematics; Sciences; History and Social Sciences
    utme | JAMB UTME | Unified Tertiary Matriculation Examination | Nigeria | Use of English; Mathematics; Physics; Chemistry; Biology; Economics
    wassce | WASSCE | West African Senior School Certificate Examination | West Africa | English Language; Mathematics; Physics; Chemistry; Biology; Economics
    neco | NECO SSCE | National Examinations Council SSCE | Nigeria | English Language; Mathematics; Physics; Chemistry; Biology
    kcse | KCSE | Kenya Certificate of Secondary Education | Kenya | Mathematics; English; Biology; Chemistry; Physics; Geography
    nsc-za | Matric (NSC) | National Senior Certificate | South Africa | Mathematics; Physical Sciences; Life Sciences; Geography; Accounting
    nbt-za | NBT | National Benchmark Tests | South Africa | Academic Literacy; Quantitative Literacy; Mathematics
    acsee | ACSEE | Advanced Certificate of Secondary Education Examination | Tanzania | Mathematics; Physics; Chemistry; Biology; Geography
    uace | UACE | Uganda Advanced Certificate of Education | Uganda | Mathematics; Physics; Chemistry; Biology; Economics
    ethiopia-eslce | Ethiopian University Entrance | Ethiopian University Entrance Examination | Ethiopia | Mathematics; English; Physics; Chemistry; Biology; Aptitude`,
  research: `
    gate-cs | GATE Computer Science | Graduate Aptitude Test in Engineering (CS) | India | Algorithms and Data Structures; Operating Systems; Databases; Computer Networks; Theory of Computation; General Aptitude
    gate-da | GATE Data Science & AI | Graduate Aptitude Test in Engineering (DA) | India | Probability and Statistics; Linear Algebra; Machine Learning; Databases; Artificial Intelligence; General Aptitude
    gate-ec | GATE Electronics | Graduate Aptitude Test in Engineering (EC) | India | Networks and Signals; Electronic Devices; Analog Circuits; Digital Circuits; Communications; General Aptitude
    gate-ee | GATE Electrical | Graduate Aptitude Test in Engineering (EE) | India | Electric Circuits; Electrical Machines; Power Systems; Control Systems; Power Electronics; General Aptitude
    gate-me | GATE Mechanical | Graduate Aptitude Test in Engineering (ME) | India | Applied Mechanics; Thermodynamics; Fluid Mechanics; Manufacturing; Engineering Mathematics; General Aptitude
    gate-ce | GATE Civil | Graduate Aptitude Test in Engineering (CE) | India | Structural Engineering; Geotechnical Engineering; Water Resources; Transportation; Environmental Engineering; General Aptitude
    ugc-net-1 | UGC NET Paper 1 | University Grants Commission National Eligibility Test, Paper 1 | India | Teaching Aptitude; Research Aptitude; Reasoning; Data Interpretation; ICT; Higher Education
    ugc-net-cs | UGC NET Computer Science | UGC NET Computer Science and Applications | India | Discrete Structures; Programming; Databases; Operating Systems; Networks; Artificial Intelligence
    csir-net-life | CSIR NET Life Sciences | CSIR UGC NET Life Sciences | India | General Aptitude; Molecular Biology; Cell Biology; Genetics; Ecology
    csir-net-physical | CSIR NET Physical Sciences | CSIR UGC NET Physical Sciences | India | General Aptitude; Classical Mechanics; Quantum Mechanics; Electromagnetism; Statistical Physics
    csir-net-chemical | CSIR NET Chemical Sciences | CSIR UGC NET Chemical Sciences | India | General Aptitude; Inorganic Chemistry; Organic Chemistry; Physical Chemistry
    csir-net-maths | CSIR NET Mathematics | CSIR UGC NET Mathematical Sciences | India | General Aptitude; Analysis; Linear Algebra; Algebra; Differential Equations
    iit-jam | IIT JAM | Joint Admission Test for Masters | India | Mathematics; Physics; Chemistry; Biotechnology
    cuet-pg | CUET PG | Common University Entrance Test (PG) | India | Language Comprehension; Quantitative Ability; Reasoning; Subject Knowledge
    nimcet | NIMCET | NIT MCA Common Entrance Test | India | Mathematics; Analytical Ability and Logical Reasoning; Computer Awareness; General English
    tifr-gs | TIFR GS | TIFR Graduate School Admissions | India | Mathematics; Physics; Chemistry; Biology; Computer Science
    icar-aieea | ICAR AIEEA PG | ICAR All India Entrance Examination for Admission | India | Agronomy; Genetics and Plant Breeding; Soil Science; Horticulture; Entomology
    ceed | CEED | Common Entrance Examination for Design | India | Visual Reasoning; Design Awareness; Logical Reasoning; Language
    gre | GRE General | Graduate Record Examinations | International | Verbal Reasoning; Quantitative Reasoning
    gre-maths | GRE Mathematics | GRE Mathematics Subject Test | International | Calculus; Algebra; Analysis; Discrete Mathematics
    gre-physics | GRE Physics | GRE Physics Subject Test | International | Classical Mechanics; Electromagnetism; Quantum Mechanics; Thermodynamics; Optics
    gre-psychology | GRE Psychology | GRE Psychology Subject Test | International | Biological; Cognitive; Social; Developmental; Clinical
    kaoyan | Kaoyan (考研) | National Postgraduate Entrance Examination | China | Mathematics; English; Professional Knowledge
    ales | ALES | Akademik Personel ve Lisansüstü Eğitimi Giriş Sınavı | Türkiye | Quantitative; Verbal
    gat-pakistan | GAT | Graduate Assessment Test (NTS) | Pakistan | Verbal Reasoning; Quantitative Reasoning; Analytical Reasoning`,
  government: `
    upsc-cse-gs | UPSC Prelims (GS) | Civil Services Preliminary Examination, General Studies | India | Polity; History; Geography; Economy; Environment; Science and Technology
    upsc-csat | UPSC Prelims (CSAT) | Civil Services Aptitude Test | India | Comprehension; Logical Reasoning; Basic Numeracy; Data Interpretation; Decision Making
    upsc-ese | UPSC ESE | Engineering Services Examination | India | Civil Engineering; Mechanical Engineering; Electrical Engineering; Electronics; General Studies
    state-psc | State PSC | State Public Service Commission Prelims | India | Polity; History; Geography; Economy; General Science; Mental Ability
    ssc-cgl | SSC CGL | Staff Selection Commission Combined Graduate Level | India | General Intelligence and Reasoning; General Awareness; Quantitative Aptitude; English Comprehension
    ssc-chsl | SSC CHSL | Staff Selection Commission Combined Higher Secondary Level | India | General Intelligence; General Awareness; Quantitative Aptitude; English Language
    ssc-mts | SSC MTS | Staff Selection Commission Multi Tasking Staff | India | Numerical Ability; Reasoning; General Awareness; English
    ssc-je | SSC JE | Staff Selection Commission Junior Engineer | India | General Intelligence and Reasoning; General Awareness; Civil Engineering; Electrical Engineering; Mechanical Engineering
    ssc-cpo | SSC CPO | Sub-Inspector in Delhi Police and CAPFs | India | Reasoning; General Awareness; Quantitative Aptitude; English Comprehension
    rrb-ntpc | RRB NTPC | Railway Non-Technical Popular Categories | India | Mathematics; General Intelligence and Reasoning; General Awareness
    rrb-group-d | RRB Group D | Railway Recruitment Board Level 1 | India | General Science; Mathematics; Reasoning; General Awareness
    rrb-alp | RRB ALP | Assistant Loco Pilot and Technician | India | Mathematics; Reasoning; General Science; Basic Engineering
    epfo | UPSC EPFO | EPFO Enforcement Officer Examination | India | English; Indian Polity; Economy; Accounting; Labour Laws; Quantitative Aptitude
    ib-acio | IB ACIO | Intelligence Bureau Assistant Central Intelligence Officer | India | General Awareness; Quantitative Aptitude; Reasoning; English; General Studies
    css-pakistan | CSS | Central Superior Services | Pakistan | English; General Science and Ability; Pakistan Affairs; Islamic Studies; History
    ppsc | PPSC | Punjab Public Service Commission | Pakistan | General Knowledge; Pakistan Studies; English; Everyday Science; Basic Mathematics
    bcs | BCS Preliminary | Bangladesh Civil Service Preliminary | Bangladesh | Bengali; English; Bangladesh Affairs; Mathematical Reasoning; General Science
    loksewa | Lok Sewa | Public Service Commission Examination | Nepal | General Knowledge; Constitution and Governance; Aptitude; English
    csc-ph | Civil Service Exam | Career Service Examination | Philippines | Verbal Ability; Numerical Ability; Analytical Ability; General Information
    cpns | CPNS (SKD) | Seleksi Kompetensi Dasar | Indonesia | National Insight; General Intelligence; Personal Characteristics
    guokao | Guokao (国考) | National Civil Service Examination | China | General Knowledge; Verbal Comprehension; Quantitative Relations; Logical Judgement; Data Analysis
    psat-kr | PSAT | Public Service Aptitude Test | South Korea | Language Logic; Data Interpretation; Situational Judgement
    kpss | KPSS | Kamu Personeli Seçme Sınavı | Türkiye | Turkish; Mathematics; History; Geography; Citizenship
    fsot | FSOT | Foreign Service Officer Test | United States | Job Knowledge; English Expression; Situational Judgement
    postal-474 | Postal Exam | USPS Virtual Entry Assessment | United States | Situational Judgement; Checking for Errors; Work Scenarios
    epso | EPSO | European Personnel Selection Office Tests | European Union | Verbal Reasoning; Numerical Reasoning; Abstract Reasoning; EU Knowledge
    uk-fast-stream | Civil Service Tests | UK Civil Service Online Tests | United Kingdom | Verbal Reasoning; Numerical Reasoning; Situational Judgement
    psc-canada | Public Service Exams | Public Service Commission Tests | Canada | Reasoning; Judgement; Numerical Ability; Written Communication`,
  banking: `
    ibps-po | IBPS PO | IBPS Probationary Officer | India | English Language; Quantitative Aptitude; Reasoning Ability; Banking Awareness; Computer Knowledge
    ibps-clerk | IBPS Clerk | IBPS Customer Service Associate | India | English Language; Numerical Ability; Reasoning Ability; Financial Awareness; Computer Knowledge
    ibps-so-it | IBPS SO (IT) | IBPS Specialist Officer, IT | India | Databases; Networking; Operating Systems; Software Engineering; Computer Security
    ibps-rrb | IBPS RRB | IBPS Regional Rural Banks | India | Reasoning; Quantitative Aptitude; Financial Awareness; Computer Knowledge; English Language
    sbi-po | SBI PO | State Bank of India Probationary Officer | India | English Language; Quantitative Aptitude; Reasoning Ability; Data Analysis; Banking Awareness
    sbi-clerk | SBI Clerk | State Bank of India Junior Associate | India | English Language; Numerical Ability; Reasoning Ability; Financial Awareness
    rbi-grade-b | RBI Grade B | Reserve Bank of India Grade B Officer | India | General Awareness; Reasoning; English Language; Quantitative Aptitude; Economics; Finance and Management
    rbi-assistant | RBI Assistant | Reserve Bank of India Assistant | India | English Language; Numerical Ability; Reasoning Ability; General Awareness; Computer Knowledge
    nabard | NABARD Grade A | NABARD Assistant Manager | India | Reasoning; Quantitative Aptitude; Agriculture and Rural Development; Economic and Social Issues; Decision Making
    sebi | SEBI Grade A | SEBI Assistant Manager | India | Commerce and Accountancy; Management; Finance; Costing; Companies Act; Economics
    lic-aao | LIC AAO | LIC Assistant Administrative Officer | India | Reasoning; Quantitative Aptitude; English Language; Insurance and Financial Awareness; General Knowledge
    niacl-ao | NIACL AO | New India Assurance Administrative Officer | India | Reasoning; English Language; Quantitative Aptitude; Insurance Awareness`,
  defence: `
    nda | NDA & NA | National Defence Academy Examination | India | Mathematics; English; Physics; Chemistry; History; Geography
    cds | CDS | Combined Defence Services Examination | India | English; General Knowledge; Elementary Mathematics
    afcat | AFCAT | Air Force Common Admission Test | India | Verbal Ability; Numerical Ability; Reasoning; General Awareness; Military Aptitude
    agniveer | Agniveer | Agniveer Common Entrance Examination | India | General Knowledge; General Science; Mathematics; Logical Reasoning
    capf-ac | UPSC CAPF | Central Armed Police Forces Assistant Commandants | India | General Ability; General Science; Polity and Economy; History; Geography
    ssc-gd | SSC GD | SSC General Duty Constable | India | Reasoning; General Knowledge; Elementary Mathematics; English
    asvab | ASVAB | Armed Services Vocational Aptitude Battery | United States | Arithmetic Reasoning; Word Knowledge; Mathematics Knowledge; General Science; Mechanical Comprehension; Electronics Information
    afoqt | AFOQT | Air Force Officer Qualifying Test | United States | Verbal Analogies; Arithmetic Reasoning; Math Knowledge; Physical Science; Aviation Information
    issb | ISSB | Inter Services Selection Board Initial Tests | Pakistan | Verbal Intelligence; Non-Verbal Intelligence; General Knowledge; English
    barb | Army Cognitive Test | British Army Cognitive Test | United Kingdom | Error Detection; Number Fluency; Word Rules; Deductive Reasoning
    ntn-police | Police Entrance | Police Officer Entrance Exam | United States | Reading Comprehension; Report Writing; Problem Solving; Mathematics`,
  teaching: `
    ctet-1 | CTET Paper 1 | Central Teacher Eligibility Test, Classes 1–5 | India | Child Development and Pedagogy; Language; Mathematics; Environmental Studies
    ctet-2 | CTET Paper 2 | Central Teacher Eligibility Test, Classes 6–8 | India | Child Development and Pedagogy; Language; Mathematics and Science; Social Studies
    state-tet | State TET | State Teacher Eligibility Test | India | Child Development and Pedagogy; Language; Mathematics; Environmental Studies
    kvs | KVS / NVS | Kendriya and Navodaya Vidyalaya Teacher Recruitment | India | Pedagogy; Reasoning; General Awareness; Computer Literacy; English
    praxis-core | Praxis Core | Praxis Core Academic Skills for Educators | United States | Reading; Writing; Mathematics
    ftce | FTCE General Knowledge | Florida Teacher Certification General Knowledge Test | United States | English Language Skills; Reading; Mathematics
    let-ph | LET | Licensure Examination for Professional Teachers | Philippines | General Education; Professional Education; Specialization
    tkt | TKT | Teaching Knowledge Test | International | Language and Background; Lesson Planning; Classroom Management
    lantite | LANTITE | Literacy and Numeracy Test for Initial Teacher Education | Australia | Reading; Writing Skills; Numeracy`,
  finance: `
    ca-foundation | CA Foundation | Chartered Accountancy Foundation | India | Accounting; Business Laws; Quantitative Aptitude; Business Economics
    ca-inter | CA Intermediate | Chartered Accountancy Intermediate | India | Advanced Accounting; Corporate Laws; Taxation; Cost Accounting; Auditing; Financial Management
    ca-final | CA Final | Chartered Accountancy Final | India | Financial Reporting; Advanced Financial Management; Auditing; Direct Tax; Indirect Tax
    cseet | CSEET | Company Secretary Executive Entrance Test | India | Business Communication; Legal Aptitude; Economic and Business Environment; Logical Reasoning
    cma-india | CMA Foundation | Cost and Management Accountancy Foundation | India | Business Laws; Accounting; Business Mathematics; Business Economics
    nism-viii | NISM Series VIII | NISM Equity Derivatives Certification | India | Futures; Options; Trading Strategies; Clearing and Settlement
    cfa-1 | CFA Level I | Chartered Financial Analyst Level I | International | Ethics; Quantitative Methods; Economics; Financial Statement Analysis; Equity; Fixed Income
    cfa-2 | CFA Level II | Chartered Financial Analyst Level II | International | Ethics; Equity Valuation; Fixed Income; Derivatives; Portfolio Management
    frm-1 | FRM Part I | Financial Risk Manager Part I | International | Foundations of Risk; Quantitative Analysis; Financial Markets and Products; Valuation and Risk Models
    acca-applied | ACCA Applied Knowledge | Association of Chartered Certified Accountants | International | Business and Technology; Management Accounting; Financial Accounting
    cima | CIMA Certificate | CIMA Certificate in Business Accounting | International | Business Economics; Management Accounting; Financial Accounting; Ethics and Law
    cpa-us | US CPA | Uniform CPA Examination | United States | Auditing; Financial Accounting and Reporting; Taxation and Regulation; Information Systems
    cma-us | US CMA | Certified Management Accountant | International | Financial Planning; Performance and Analytics; Corporate Finance; Risk Management; Ethics
    cia | CIA Part 1 | Certified Internal Auditor Part 1 | International | Foundations of Internal Auditing; Independence; Governance and Risk; Fraud Risks
    ea-us | Enrolled Agent | Special Enrollment Examination | United States | Individuals; Businesses; Representation and Procedures
    sie | FINRA SIE | Securities Industry Essentials | United States | Capital Markets; Products and Risks; Trading and Accounts; Regulatory Framework
    series-7 | Series 7 | General Securities Representative Examination | United States | Equity Securities; Debt Securities; Options; Investment Companies; Customer Accounts
    soa-p | Actuarial Exam P | SOA Exam P (Probability) | International | General Probability; Univariate Random Variables; Multivariate Random Variables
    actuarial-cs1 | Actuarial CS1 | Actuarial Statistics | India and United Kingdom | Distributions; Statistical Inference; Regression; Bayesian Statistics
    pmp | PMP | Project Management Professional | International | People; Process; Business Environment; Agile Approaches
    capm | CAPM | Certified Associate in Project Management | International | Project Fundamentals; Predictive Methods; Agile Methods; Business Analysis
    prince2 | PRINCE2 Foundation | PRINCE2 Foundation | International | Principles; Practices; Processes; People
    six-sigma-gb | Six Sigma Green Belt | Lean Six Sigma Green Belt | International | Define; Measure; Analyze; Improve; Control
    shrm-cp | SHRM-CP | SHRM Certified Professional | International | People; Organization; Workplace; Behavioral Competencies
    real-estate-us | Real Estate License | Real Estate Salesperson National Exam | United States | Property Ownership; Contracts; Financing; Agency; Valuation`,
  it: `
    ccna | Cisco CCNA | Cisco Certified Network Associate | International | Network Fundamentals; Network Access; IP Connectivity; IP Services; Security Fundamentals; Automation
    ccnp-encor | Cisco CCNP ENCOR | Implementing Cisco Enterprise Network Core Technologies | International | Architecture; Virtualization; Infrastructure; Network Assurance; Security
    comptia-a | CompTIA A+ | CompTIA A+ | International | Hardware; Networking; Operating Systems; Security; Troubleshooting
    comptia-network | CompTIA Network+ | CompTIA Network+ | International | Networking Concepts; Network Implementation; Network Operations; Network Security; Troubleshooting
    comptia-security | CompTIA Security+ | CompTIA Security+ | International | Security Concepts; Threats and Mitigations; Security Architecture; Security Operations; Governance
    comptia-linux | CompTIA Linux+ | CompTIA Linux+ | International | System Management; Security; Scripting and Containers; Troubleshooting
    cissp | CISSP | Certified Information Systems Security Professional | International | Risk Management; Asset Security; Security Architecture; Network Security; Identity and Access; Security Operations
    cisa | CISA | Certified Information Systems Auditor | International | Audit Process; IT Governance; Systems Development; Operations and Resilience; Protection of Assets
    cism | CISM | Certified Information Security Manager | International | Security Governance; Risk Management; Security Program; Incident Management
    ceh | CEH | Certified Ethical Hacker (concepts) | International | Security Fundamentals; Network Defence; Web Application Security; Cryptography; Security Controls
    aws-ccp | AWS Cloud Practitioner | AWS Certified Cloud Practitioner | International | Cloud Concepts; Security and Compliance; Technology and Services; Billing and Pricing
    aws-saa | AWS Solutions Architect | AWS Certified Solutions Architect – Associate | International | Secure Architectures; Resilient Architectures; High-Performing Architectures; Cost-Optimized Architectures
    aws-dva | AWS Developer | AWS Certified Developer – Associate | International | Development with AWS; Security; Deployment; Troubleshooting
    az-900 | Azure Fundamentals | Microsoft Azure Fundamentals (AZ-900) | International | Cloud Concepts; Architecture and Services; Management and Governance
    az-104 | Azure Administrator | Microsoft Azure Administrator (AZ-104) | International | Identities and Governance; Storage; Compute; Virtual Networks; Monitoring
    gcp-ace | Google Cloud Engineer | Google Associate Cloud Engineer | International | Cloud Environment Setup; Planning Solutions; Deployment; Operations; Access and Security
    cka | CKA | Certified Kubernetes Administrator | International | Cluster Architecture; Workloads and Scheduling; Services and Networking; Storage; Troubleshooting
    terraform | Terraform Associate | HashiCorp Certified: Terraform Associate | International | Infrastructure as Code; Terraform Basics; Modules; State; Workflow
    rhcsa | RHCSA | Red Hat Certified System Administrator | International | Essential Tools; Storage; File Systems; Users and Groups; Security
    ocp-java | Oracle Java (OCP) | Oracle Certified Professional: Java SE Developer | International | Java Types; Object-Oriented Programming; Exceptions; Collections and Streams; Concurrency
    pcep | PCEP Python | Certified Entry-Level Python Programmer | International | Computer Programming Basics; Control Flow; Data Collections; Functions and Exceptions
    psm-1 | Scrum Master (PSM I) | Professional Scrum Master I | International | Scrum Theory; Scrum Team; Scrum Events; Scrum Artifacts
    itil-4 | ITIL 4 Foundation | ITIL 4 Foundation | International | Key Concepts; Guiding Principles; Four Dimensions; Service Value System; Practices
    istqb | ISTQB Foundation | ISTQB Certified Tester Foundation Level | International | Fundamentals of Testing; Testing in the Lifecycle; Static Testing; Test Techniques; Test Management
    nielit-ccc | NIELIT CCC | Course on Computer Concepts | India | Introduction to Computers; Operating Systems; Word Processing; Spreadsheets; Internet and Email`,
  language: `
    ielts | IELTS | International English Language Testing System | International | Vocabulary; Grammar; Short Reading; Collocations
    toefl | TOEFL iBT | Test of English as a Foreign Language | International | Academic Vocabulary; Grammar; Short Reading; Sentence Completion
    pte | PTE Academic | Pearson Test of English Academic | International | Vocabulary; Grammar; Short Reading; Fill in the Blanks
    duolingo-english | Duolingo English Test | Duolingo English Test | International | Vocabulary; Grammar; Sentence Completion; Short Reading
    toeic | TOEIC | Test of English for International Communication | International | Business Vocabulary; Grammar; Text Completion; Short Reading
    cambridge-b2 | Cambridge B2 First | B2 First (FCE) | International | Use of English; Vocabulary; Grammar; Word Formation
    cambridge-c1 | Cambridge C1 Advanced | C1 Advanced (CAE) | International | Use of English; Vocabulary; Grammar; Word Formation
    oet | OET | Occupational English Test | International | Medical Vocabulary; Grammar; Short Reading; Workplace Communication
    celpip | CELPIP | Canadian English Language Proficiency Index Program | Canada | Vocabulary; Grammar; Short Reading; Everyday Communication
    delf-b1 | DELF B1 | Diplôme d'études en langue française (questions in French) | International | Vocabulaire; Grammaire; Compréhension écrite; Conjugaison
    dalf-c1 | DALF C1 | Diplôme approfondi de langue française (questions in French) | International | Vocabulaire; Grammaire; Compréhension écrite; Expressions
    tef | TEF Canada | Test d'évaluation de français (questions in French) | Canada | Vocabulaire; Grammaire; Compréhension écrite
    goethe-a1 | Goethe A1 | Goethe-Zertifikat A1 (questions in German) | International | Wortschatz; Grammatik; Leseverstehen
    goethe-b1 | Goethe B1 | Goethe-Zertifikat B1 (questions in German) | International | Wortschatz; Grammatik; Leseverstehen
    testdaf | TestDaF | Test Deutsch als Fremdsprache (questions in German) | International | Wortschatz; Grammatik; Leseverstehen
    dele-b2 | DELE B2 | Diploma de Español como Lengua Extranjera (questions in Spanish) | International | Vocabulario; Gramática; Comprensión de lectura; Expresiones
    siele | SIELE | Servicio Internacional de Evaluación de la Lengua Española (questions in Spanish) | International | Vocabulario; Gramática; Comprensión de lectura
    cils | CILS B1 | Certificazione di Italiano come Lingua Straniera (questions in Italian) | International | Lessico; Grammatica; Comprensione della lettura
    celpe-bras | Celpe-Bras | Certificado de Proficiência em Língua Portuguesa (questions in Portuguese) | International | Vocabulário; Gramática; Compreensão de leitura
    jlpt-n5 | JLPT N5 | Japanese-Language Proficiency Test N5 (questions in Japanese) | International | Vocabulary; Kanji; Grammar; Short Reading
    jlpt-n3 | JLPT N3 | Japanese-Language Proficiency Test N3 (questions in Japanese) | International | Vocabulary; Kanji; Grammar; Short Reading
    jlpt-n1 | JLPT N1 | Japanese-Language Proficiency Test N1 (questions in Japanese) | International | Vocabulary; Kanji; Grammar; Short Reading
    hsk-3 | HSK 3 | Hanyu Shuiping Kaoshi Level 3 (questions in Chinese) | International | Vocabulary; Characters; Grammar; Short Reading
    hsk-5 | HSK 5 | Hanyu Shuiping Kaoshi Level 5 (questions in Chinese) | International | Vocabulary; Grammar; Short Reading; Sentence Completion
    topik-1 | TOPIK I | Test of Proficiency in Korean I (questions in Korean) | International | Vocabulary; Grammar; Short Reading
    topik-2 | TOPIK II | Test of Proficiency in Korean II (questions in Korean) | International | Vocabulary; Grammar; Short Reading
    torfl | TORFL B1 | Test of Russian as a Foreign Language (questions in Russian) | International | Vocabulary; Grammar; Short Reading`,
  school: `
    cbse-10 | CBSE Class 10 | CBSE Secondary School Examination | India | Mathematics; Science; Social Science; English
    cbse-12-science | CBSE Class 12 Science | CBSE Senior School Certificate, Science | India | Physics; Chemistry; Mathematics; Biology; Computer Science
    cbse-12-commerce | CBSE Class 12 Commerce | CBSE Senior School Certificate, Commerce | India | Accountancy; Business Studies; Economics; Mathematics
    cbse-12-humanities | CBSE Class 12 Humanities | CBSE Senior School Certificate, Humanities | India | History; Geography; Political Science; Psychology; Sociology
    icse-10 | ICSE Class 10 | Indian Certificate of Secondary Education | India | Mathematics; Physics; Chemistry; Biology; English; History and Civics
    isc-12 | ISC Class 12 | Indian School Certificate | India | Physics; Chemistry; Mathematics; Biology; English
    nmms | NMMS | National Means-cum-Merit Scholarship | India | Mental Ability; Mathematics; Science; Social Science
    jnvst | JNVST | Jawahar Navodaya Vidyalaya Selection Test | India | Mental Ability; Arithmetic; Language
    aissee | Sainik School (AISSEE) | All India Sainik Schools Entrance Examination | India | Mathematics; Intelligence; Language; General Knowledge
    sof-nso | SOF NSO | National Science Olympiad | India | Logical Reasoning; Science; Achievers Section
    sof-imo | SOF IMO | International Mathematics Olympiad (SOF) | India | Logical Reasoning; Mathematical Reasoning; Everyday Mathematics
    ioqm | IOQM | Indian Olympiad Qualifier in Mathematics | India | Algebra; Geometry; Number Theory; Combinatorics
    nsep | NSEP / INPhO | National Standard Examination in Physics | India | Mechanics; Electromagnetism; Thermodynamics; Optics; Modern Physics
    gcse | GCSE | General Certificate of Secondary Education | United Kingdom | Mathematics; English Language; Biology; Chemistry; Physics; Geography
    igcse | IGCSE | International GCSE | International | Mathematics; English; Biology; Chemistry; Physics; Computer Science
    eleven-plus | 11 Plus | Eleven-Plus Grammar School Test | United Kingdom | Verbal Reasoning; Non-Verbal Reasoning; Mathematics; English
    ukmt | UKMT Challenge | UK Senior Mathematical Challenge | United Kingdom | Algebra; Geometry; Number; Combinatorics
    amc-10-12 | AMC 10/12 | American Mathematics Competitions | United States | Algebra; Geometry; Number Theory; Counting and Probability
    ssat | SSAT | Secondary School Admission Test | United States | Quantitative; Verbal; Reading
    isee | ISEE | Independent School Entrance Examination | United States | Verbal Reasoning; Quantitative Reasoning; Reading Comprehension; Mathematics Achievement
    shsat | SHSAT | Specialized High Schools Admissions Test | United States | English Language Arts; Mathematics
    ged | GED | General Educational Development | United States | Mathematical Reasoning; Language Arts; Science; Social Studies
    hiset | HiSET | High School Equivalency Test | United States | Reading; Writing; Mathematics; Science; Social Studies
    regents | NY Regents | New York State Regents Examinations | United States | Algebra; Geometry; Living Environment; Global History; English
    psle | PSLE | Primary School Leaving Examination | Singapore | English; Mathematics; Science
    o-level-sg | O-Level | Singapore-Cambridge GCE Ordinary Level | Singapore | Mathematics; English; Physics; Chemistry; Geography
    spm | SPM | Sijil Pelajaran Malaysia | Malaysia | Mathematics; English; Physics; Chemistry; Biology; History
    ssc-bd | SSC | Secondary School Certificate | Bangladesh | Mathematics; English; General Science; Bangladesh Studies
    matric-pk | Matric | Secondary School Certificate (Pakistan) | Pakistan | Mathematics; Physics; Chemistry; Biology; English
    see-nepal | SEE | Secondary Education Examination | Nepal | Mathematics; Science; English; Social Studies
    ol-srilanka | O/L Sri Lanka | GCE Ordinary Level (Sri Lanka) | Sri Lanka | Mathematics; Science; English; History
    bece | BECE | Basic Education Certificate Examination | West Africa | Mathematics; English; Science; Social Studies
    brevet | Brevet | Diplôme national du brevet | France | Mathematics; French; History and Geography; Science
    zhongkao | Zhongkao (中考) | Senior High School Entrance Examination | China | Chinese; Mathematics; English; Physics; Chemistry`,
  citizenship: `
    us-citizenship | US Citizenship Test | US Naturalization Civics Test | United States | American Government; American History; Rights and Responsibilities; Geography and Symbols
    life-in-uk | Life in the UK | Life in the UK Test | United Kingdom | Values and Principles; History; Traditions and Culture; Government and Law
    canada-citizenship | Canadian Citizenship Test | Canadian Citizenship Test | Canada | Rights and Responsibilities; History; Government; Geography and Symbols
    australia-citizenship | Australian Citizenship Test | Australian Citizenship Test | Australia | Australia and its People; Democratic Beliefs and Rights; Government and Law; Australian Values
    einbuergerungstest | Einbürgerungstest | German Naturalization Test (questions in German) | Germany | Politik in der Demokratie; Geschichte und Verantwortung; Mensch und Gesellschaft
    india-ll | Learner's Licence | Learner's Licence Test | India | Road Signs; Traffic Rules; Safe Driving; Documents
    uk-theory | UK Driving Theory | DVSA Driving Theory Test | United Kingdom | Road Signs; Rules of the Road; Safety and Your Vehicle; Hazard Awareness; Vulnerable Road Users
    us-dmv | US Driver's Permit | DMV Learner's Permit Test | United States | Road Signs; Right of Way; Safe Driving; Parking and Signals
    australia-dkt | Australian Learner's Test | Driver Knowledge Test | Australia | Road Signs; Give Way Rules; Safe Driving; Alcohol and Fatigue`,
};

export const EXAMS: readonly Exam[] = EXAM_GROUPS.flatMap((group) =>
  CATALOGUE[group]
    .trim()
    .split('\n')
    .map((line) => {
      const [id, name, fullName, country, sections] = line.split('|').map((part) => part.trim());
      return { id, name, fullName, country, group, sections: sections.split(';').map((section) => section.trim()) };
    }),
);

const BY_ID = new Map(EXAMS.map((exam) => [exam.id, exam]));

export function findExam(id: string | null | undefined): Exam | undefined {
  return id ? BY_ID.get(id) : undefined;
}

/** Lower case without accents, so "medico" finds "Médico". */
function searchable(text: string): string {
  return text.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase();
}

const SEARCH_TEXT = new Map(
  EXAMS.map((exam) => [
    exam.id,
    searchable([exam.name, exam.fullName, exam.country, EXAM_GROUP_LABELS[exam.group], ...exam.sections, exam.id].join(' ')),
  ]),
);

/** Exams that contain every word of `query`. Matches in the name come first. */
export function searchExams(query: string, group?: ExamGroup | '', country?: string): Exam[] {
  const words = searchable(query).split(/\s+/).filter(Boolean);
  const found = EXAMS.filter(
    (exam) =>
      (!group || exam.group === group) &&
      (!country || exam.country === country) &&
      words.every((word) => SEARCH_TEXT.get(exam.id)?.includes(word)),
  );
  if (words.length === 0) return found;
  const phrase = words.join(' ');
  const rank = (exam: Exam): number => {
    const name = searchable(exam.name);
    if (name === phrase) return 0;
    if (name.startsWith(phrase)) return 1;
    return words.every((word) => name.includes(word)) ? 2 : 3;
  };
  return found.sort((a, b) => rank(a) - rank(b));
}
