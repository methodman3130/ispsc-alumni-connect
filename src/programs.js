// Degree programmes offered by Ilocos Sur Polytechnic State College, from the college's
// published Program Offerings (https://ispsc.edu.ph/academics/program-offerings/).
// Used as autocomplete suggestions only: members can still type any value, because
// older graduates hold programmes that are no longer offered.
export const BACHELOR_PROGRAMS = [
  'Bachelor of Arts in English Language',
  'Bachelor of Arts in Political Science',
  'Bachelor of Arts in Psychology',
  'Bachelor of Arts in Social Science',
  'Bachelor of Culture and Arts Education',
  'Bachelor of Elementary Education',
  'Bachelor of Physical Education',
  'Bachelor of Public Administration',
  'Bachelor of Secondary Education',
  'Bachelor of Technical-Vocational Teacher Education',
  'Bachelor of Technology and Livelihood Education',
  'Bachelor of Science in Agricultural and Biosystems Engineering',
  'Bachelor of Science in Agriculture',
  'Bachelor of Science in Business Administration',
  'Bachelor of Science in Computer Science',
  'Bachelor of Science in Criminology',
  'Bachelor of Science in Development Communication',
  'Bachelor of Science in Entrepreneurship',
  'Bachelor of Science in Fisheries',
  'Bachelor of Science in Forestry',
  'Bachelor of Science in Hospitality Management',
  'Bachelor of Science in Industrial Technology',
  'Bachelor of Science in Information Systems',
  'Bachelor of Science in Information Technology',
  'Bachelor of Science in Mathematics',
  'Bachelor of Science in Mechatronics Technology',
  'Bachelor of Science in Midwifery',
  'Bachelor of Science in Nursing',
  'Bachelor of Science in Office Administration',
  'Bachelor of Science in Tourism Management',
  // Former programmes that existing alumni hold.
  'Bachelor of Science in Agricultural Education',
  'Bachelor of Science in Hotel and Restaurant Management',
]
const withMajors = (base, majors) => [base, ...majors.map((m) => `${base} major in ${m}`)]
export const MASTERS_PROGRAMS = [
  ...withMajors('Master of Science in Education', ['General Education', 'General Science', 'English', 'Mathematics', 'Technology and Livelihood Education']),
  ...withMajors('Master of Arts in Education', ['Educational Management', 'General Education', 'General Science', 'English', 'Mathematics']),
  ...withMajors('Master of Science in Agriculture', ['Agronomy', 'Extension Education', 'Animal Science', 'Horticulture', 'Rural Development']),
]
export const DOCTORATE_PROGRAMS = [
  'Doctor of Education in Educational Management',
  'Doctor of Philosophy in English Language Education',
  'Doctor of Philosophy in Agronomy',
  'Doctor of Philosophy in Technology Education Management',
]
export const MAJORS = [
  'Agribusiness Management and Entrepreneurship', 'Agronomy', 'Animal Husbandry', 'Apparel Technology', 'Aquaculture',
  'Automotive Technology', 'Business and Data Analytics', 'Capture Fisheries', 'Electrical Technology', 'Electronics Technology',
  'English', 'Fish Processing', 'Food and Service Management', 'Food Technology', 'Garments, Fashion and Design',
  'General Fisheries', 'Agri-Fishery Arts', 'Financial Management', 'Filipino', 'Home Economics', 'Horticulture',
  'Human Resource Development Management', 'Marketing Management', 'Mathematics', 'Networking and Cybersecurity',
  'Post Harvest Technology', 'Science', 'Service Management', 'Social Studies', 'Web Development and Mobile',
  'Agricultural Crops Production',
].sort()
// Senior high school strands are the Department of Education's standard ones, not ISPSC's.
export const SHS_STRANDS = ['STEM', 'ABM', 'HUMSS', 'GAS', 'TVL - Home Economics', 'TVL - Industrial Arts', 'TVL - ICT', 'TVL - Agri-Fishery Arts', 'Arts and Design', 'Sports']
export const yearOptions = () => { const top = new Date().getFullYear() + 1; return Array.from({ length: top - 1949 }, (_, i) => top - i) }

export const CAMPUSES = ['Santa Maria Campus', 'Narvacan Campus', 'Santiago Campus', 'Candon Campus', 'Tagudin Campus', 'Cervantes Campus', 'Main Campus']
