import playerImagesJson from "../data/playerImages.json";

const PLAYER_IMAGES = playerImagesJson as Record<string, string>;

export type TeamMembership = "full" | "associate";
export type PlayerRole = "batter" | "bowler" | "allrounder" | "wicketkeeper";

export interface TeamPlayer {
  id?: string;
  name: string;
  role: PlayerRole;
  battingOrder: number;
  batRating: number; // 0.70 (tail) -> 1.20 (elite batter)
  bowlRating: number; // 0.00 (non-bowler) or 0.75 -> 1.20 (elite bowler)
  isCaptain?: boolean;
  isWicketkeeper?: boolean;
  canBowl: boolean;
  imageUrl?: string | null;
}

export interface InternationalTeam {
  id: string;
  code: string;
  name: string;
  membership: TeamMembership;
  enabled?: boolean;
  logoUrl?: string | null;
  colors: {
    primary: string;
    secondary: string;
    jersey: string;
    collar: string;
  };
  captain: string;
  wicketkeeper: string;
  homeVenues: string[];
  players: TeamPlayer[];
}

export interface FixtureProposal {
  teamA: string;
  teamB: string;
  venue: string;
}

export interface TossResult {
  winner: string;
  decision: "bat" | "bowl";
  battingFirst: string;
  bowlingFirst: string;
  summary: string;
}

function p(
  name: string,
  role: PlayerRole,
  battingOrder: number,
  batRating: number,
  bowlRating: number,
  canBowl: boolean,
  flags?: { isCaptain?: boolean; isWicketkeeper?: boolean },
): TeamPlayer {
  return {
    name,
    role,
    battingOrder,
    batRating,
    bowlRating,
    canBowl,
    ...(flags?.isCaptain ? { isCaptain: true } : {}),
    ...(flags?.isWicketkeeper ? { isWicketkeeper: true } : {}),
  };
}

/**
 * Configurable demo rosters for 12 ICC Full Members + 8 Associate nations.
 * Marked as demo squads for simulation rather than live official selection feeds.
 */
export const INTERNATIONAL_TEAMS: InternationalTeam[] = [
  {
    id: "ind",
    code: "IND",
    name: "India",
    membership: "full",
    colors: { primary: "#1D4ED8", secondary: "#F97316", jersey: "#2563EB", collar: "#1E3A8A" },
    captain: "Suryakumar Yadav",
    wicketkeeper: "Rishabh Pant",
    homeVenues: ["Wankhede Stadium, Mumbai", "Eden Gardens, Kolkata", "M. Chinnaswamy Stadium, Bengaluru"],
    players: [
      p("Rohit Sharma", "batter", 1, 1.15, 0, false),
      p("Yashasvi Jaiswal", "batter", 2, 1.12, 0, false),
      p("Virat Kohli", "batter", 3, 1.18, 0, false),
      p("Suryakumar Yadav", "batter", 4, 1.20, 0, false, { isCaptain: true }),
      p("Rishabh Pant", "wicketkeeper", 5, 1.08, 0, false, { isWicketkeeper: true }),
      p("Hardik Pandya", "allrounder", 6, 1.08, 1.02, true),
      p("Ravindra Jadeja", "allrounder", 7, 0.98, 1.05, true),
      p("Axar Patel", "allrounder", 8, 0.95, 1.06, true),
      p("Kuldeep Yadav", "bowler", 9, 0.72, 1.12, true),
      p("Jasprit Bumrah", "bowler", 10, 0.70, 1.22, true),
      p("Arshdeep Singh", "bowler", 11, 0.70, 1.08, true),
    ],
  },
  {
    id: "aus",
    code: "AUS",
    name: "Australia",
    membership: "full",
    colors: { primary: "#EAB308", secondary: "#166534", jersey: "#FACC15", collar: "#166534" },
    captain: "Mitchell Marsh",
    wicketkeeper: "Josh Inglis",
    homeVenues: ["Melbourne Cricket Ground, Melbourne", "Sydney Cricket Ground, Sydney", "Adelaide Oval, Adelaide"],
    players: [
      p("Travis Head", "batter", 1, 1.16, 0, false),
      p("Mitchell Marsh", "allrounder", 2, 1.10, 0.90, true, { isCaptain: true }),
      p("Steve Smith", "batter", 3, 1.08, 0, false),
      p("Glenn Maxwell", "allrounder", 4, 1.14, 0.95, true),
      p("Marcus Stoinis", "allrounder", 5, 1.06, 0.96, true),
      p("Tim David", "batter", 6, 1.09, 0, false),
      p("Josh Inglis", "wicketkeeper", 7, 1.02, 0, false, { isWicketkeeper: true }),
      p("Pat Cummins", "bowler", 8, 0.82, 1.12, true),
      p("Mitchell Starc", "bowler", 9, 0.76, 1.15, true),
      p("Adam Zampa", "bowler", 10, 0.70, 1.10, true),
      p("Josh Hazlewood", "bowler", 11, 0.70, 1.14, true),
    ],
  },
  {
    id: "eng",
    code: "ENG",
    name: "England",
    membership: "full",
    colors: { primary: "#1E3A8A", secondary: "#DC2626", jersey: "#DC2626", collar: "#1E3A8A" },
    captain: "Jos Buttler",
    wicketkeeper: "Jos Buttler",
    homeVenues: ["Lord's Cricket Ground, London", "The Oval, London", "Old Trafford, Manchester"],
    players: [
      p("Phil Salt", "batter", 1, 1.12, 0, false),
      p("Jos Buttler", "wicketkeeper", 2, 1.16, 0, false, { isCaptain: true, isWicketkeeper: true }),
      p("Will Jacks", "allrounder", 3, 1.04, 0.88, true),
      p("Harry Brook", "batter", 4, 1.10, 0, false),
      p("Liam Livingstone", "allrounder", 5, 1.08, 0.92, true),
      p("Moeen Ali", "allrounder", 6, 0.98, 0.95, true),
      p("Sam Curran", "allrounder", 7, 0.94, 1.04, true),
      p("Chris Jordan", "bowler", 8, 0.80, 0.98, true),
      p("Jofra Archer", "bowler", 9, 0.75, 1.14, true),
      p("Adil Rashid", "bowler", 10, 0.72, 1.12, true),
      p("Mark Wood", "bowler", 11, 0.70, 1.08, true),
    ],
  },
  {
    id: "pak",
    code: "PAK",
    name: "Pakistan",
    membership: "full",
    colors: { primary: "#15803D", secondary: "#14532D", jersey: "#15803D", collar: "#86EFAC" },
    captain: "Babar Azam",
    wicketkeeper: "Mohammad Rizwan",
    homeVenues: ["Gaddafi Stadium, Lahore", "National Stadium, Karachi", "Rawalpindi Cricket Stadium"],
    players: [
      p("Mohammad Rizwan", "wicketkeeper", 1, 1.10, 0, false, { isWicketkeeper: true }),
      p("Babar Azam", "batter", 2, 1.14, 0, false, { isCaptain: true }),
      p("Fakhar Zaman", "batter", 3, 1.06, 0, false),
      p("Saim Ayub", "batter", 4, 1.02, 0, false),
      p("Iftikhar Ahmed", "allrounder", 5, 1.00, 0.88, true),
      p("Shadab Khan", "allrounder", 6, 0.96, 1.04, true),
      p("Imad Wasim", "allrounder", 7, 0.94, 1.02, true),
      p("Shaheen Afridi", "bowler", 8, 0.80, 1.16, true),
      p("Naseem Shah", "bowler", 9, 0.74, 1.08, true),
      p("Haris Rauf", "bowler", 10, 0.70, 1.10, true),
      p("Abrar Ahmed", "bowler", 11, 0.68, 1.04, true),
    ],
  },
  {
    id: "nz",
    code: "NZ",
    name: "New Zealand",
    membership: "full",
    colors: { primary: "#111827", secondary: "#475569", jersey: "#111827", collar: "#94A3B8" },
    captain: "Mitchell Santner",
    wicketkeeper: "Devon Conway",
    homeVenues: ["Eden Park, Auckland", "Sky Stadium, Wellington", "Hagley Oval, Christchurch"],
    players: [
      p("Finn Allen", "batter", 1, 1.10, 0, false),
      p("Devon Conway", "wicketkeeper", 2, 1.09, 0, false, { isWicketkeeper: true }),
      p("Kane Williamson", "batter", 3, 1.12, 0, false),
      p("Daryl Mitchell", "allrounder", 4, 1.06, 0.90, true),
      p("Glenn Phillips", "allrounder", 5, 1.10, 0.88, true),
      p("Mark Chapman", "batter", 6, 1.00, 0, false),
      p("Mitchell Santner", "allrounder", 7, 0.94, 1.10, true, { isCaptain: true }),
      p("Rachin Ravindra", "allrounder", 8, 1.02, 0.94, true),
      p("Trent Boult", "bowler", 9, 0.74, 1.14, true),
      p("Lockie Ferguson", "bowler", 10, 0.70, 1.10, true),
      p("Tim Southee", "bowler", 11, 0.76, 1.04, true),
    ],
  },
  {
    id: "sa",
    code: "SA",
    name: "South Africa",
    membership: "full",
    colors: { primary: "#166534", secondary: "#FACC15", jersey: "#15803D", collar: "#FACC15" },
    captain: "Aiden Markram",
    wicketkeeper: "Quinton de Kock",
    homeVenues: ["Wanderers Stadium, Johannesburg", "Newlands, Cape Town", "SuperSport Park, Centurion"],
    players: [
      p("Quinton de Kock", "wicketkeeper", 1, 1.12, 0, false, { isWicketkeeper: true }),
      p("Reeza Hendricks", "batter", 2, 1.04, 0, false),
      p("Aiden Markram", "allrounder", 3, 1.10, 0.90, true, { isCaptain: true }),
      p("Heinrich Klaasen", "batter", 4, 1.18, 0, false),
      p("David Miller", "batter", 5, 1.12, 0, false),
      p("Tristan Stubbs", "batter", 6, 1.06, 0, false),
      p("Marco Jansen", "allrounder", 7, 0.92, 1.06, true),
      p("Keshav Maharaj", "bowler", 8, 0.78, 1.06, true),
      p("Kagiso Rabada", "bowler", 9, 0.74, 1.16, true),
      p("Anrich Nortje", "bowler", 10, 0.70, 1.12, true),
      p("Tabraiz Shamsi", "bowler", 11, 0.68, 1.06, true),
    ],
  },
  {
    id: "sl",
    code: "SL",
    name: "Sri Lanka",
    membership: "full",
    colors: { primary: "#1E40AF", secondary: "#F59E0B", jersey: "#1D4ED8", collar: "#FACC15" },
    captain: "Charith Asalanka",
    wicketkeeper: "Kusal Mendis",
    homeVenues: ["R. Premadasa Stadium, Colombo", "Pallekele International Stadium"],
    players: [
      p("Pathum Nissanka", "batter", 1, 1.08, 0, false),
      p("Kusal Mendis", "wicketkeeper", 2, 1.06, 0, false, { isWicketkeeper: true }),
      p("Kamindu Mendis", "allrounder", 3, 1.02, 0.88, true),
      p("Charith Asalanka", "batter", 4, 1.06, 0, false, { isCaptain: true }),
      p("Dasun Shanaka", "allrounder", 5, 0.98, 0.94, true),
      p("Wanindu Hasaranga", "allrounder", 6, 0.96, 1.14, true),
      p("Angelo Mathews", "allrounder", 7, 0.96, 0.92, true),
      p("Maheesh Theekshana", "bowler", 8, 0.72, 1.08, true),
      p("Matheesha Pathirana", "bowler", 9, 0.68, 1.12, true),
      p("Dushmantha Chameera", "bowler", 10, 0.70, 1.02, true),
      p("Nuwan Thushara", "bowler", 11, 0.68, 1.00, true),
    ],
  },
  {
    id: "ban",
    code: "BAN",
    name: "Bangladesh",
    membership: "full",
    colors: { primary: "#047857", secondary: "#DC2626", jersey: "#047857", collar: "#DC2626" },
    captain: "Najmul Hossain Shanto",
    wicketkeeper: "Litton Das",
    homeVenues: ["Sher-e-Bangla Stadium, Dhaka", "Zahur Ahmed Chowdhury Stadium, Chattogram"],
    players: [
      p("Litton Das", "wicketkeeper", 1, 1.04, 0, false, { isWicketkeeper: true }),
      p("Tanzid Hasan", "batter", 2, 0.98, 0, false),
      p("Najmul Hossain Shanto", "batter", 3, 1.02, 0, false, { isCaptain: true }),
      p("Towhid Hridoy", "batter", 4, 1.02, 0, false),
      p("Shakib Al Hasan", "allrounder", 5, 1.04, 1.08, true),
      p("Mahmudullah", "allrounder", 6, 0.98, 0.88, true),
      p("Rishad Hossain", "allrounder", 7, 0.88, 1.02, true),
      p("Mahedi Hasan", "allrounder", 8, 0.86, 1.00, true),
      p("Taskin Ahmed", "bowler", 9, 0.72, 1.06, true),
      p("Mustafizur Rahman", "bowler", 10, 0.68, 1.10, true),
      p("Tanzim Hasan Sakib", "bowler", 11, 0.70, 1.00, true),
    ],
  },
  {
    id: "afg",
    code: "AFG",
    name: "Afghanistan",
    membership: "full",
    colors: { primary: "#1D4ED8", secondary: "#DC2626", jersey: "#2563EB", collar: "#DC2626" },
    captain: "Rashid Khan",
    wicketkeeper: "Rahmanullah Gurbaz",
    homeVenues: ["Sharjah Cricket Stadium, Sharjah", "Rajiv Gandhi Stadium, Dehradun"],
    players: [
      p("Rahmanullah Gurbaz", "wicketkeeper", 1, 1.10, 0, false, { isWicketkeeper: true }),
      p("Ibrahim Zadran", "batter", 2, 1.04, 0, false),
      p("Azmatullah Omarzai", "allrounder", 3, 1.02, 0.98, true),
      p("Gulbadin Naib", "allrounder", 4, 0.98, 0.94, true),
      p("Mohammad Nabi", "allrounder", 5, 1.00, 1.02, true),
      p("Najibullah Zadran", "batter", 6, 0.98, 0, false),
      p("Karim Janat", "allrounder", 7, 0.92, 0.94, true),
      p("Rashid Khan", "allrounder", 8, 0.94, 1.20, true, { isCaptain: true }),
      p("Noor Ahmad", "bowler", 9, 0.72, 1.08, true),
      p("Naveen-ul-Haq", "bowler", 10, 0.70, 1.06, true),
      p("Fazalhaq Farooqi", "bowler", 11, 0.68, 1.10, true),
    ],
  },
  {
    id: "wi",
    code: "WI",
    name: "West Indies",
    membership: "full",
    colors: { primary: "#7F1D1D", secondary: "#FACC15", jersey: "#7F1D1D", collar: "#FACC15" },
    captain: "Rovman Powell",
    wicketkeeper: "Nicholas Pooran",
    homeVenues: ["Kensington Oval, Bridgetown", "Queen's Park Oval, Port of Spain", "Sabina Park, Kingston"],
    players: [
      p("Brandon King", "batter", 1, 1.04, 0, false),
      p("Johnson Charles", "batter", 2, 1.02, 0, false),
      p("Nicholas Pooran", "wicketkeeper", 3, 1.16, 0, false, { isWicketkeeper: true }),
      p("Rovman Powell", "batter", 4, 1.10, 0, false, { isCaptain: true }),
      p("Sherfane Rutherford", "batter", 5, 1.04, 0, false),
      p("Andre Russell", "allrounder", 6, 1.14, 1.02, true),
      p("Romario Shepherd", "allrounder", 7, 0.98, 0.96, true),
      p("Roston Chase", "allrounder", 8, 0.94, 1.00, true),
      p("Akeal Hosein", "bowler", 9, 0.80, 1.08, true),
      p("Alzarri Joseph", "bowler", 10, 0.74, 1.06, true),
      p("Gudakesh Motie", "bowler", 11, 0.70, 1.06, true),
    ],
  },
  {
    id: "zim",
    code: "ZIM",
    name: "Zimbabwe",
    membership: "full",
    colors: { primary: "#DC2626", secondary: "#111827", jersey: "#DC2626", collar: "#FACC15" },
    captain: "Sikandar Raza",
    wicketkeeper: "Clive Madande",
    homeVenues: ["Harare Sports Club, Harare", "Queens Sports Club, Bulawayo"],
    players: [
      p("Tadiwanashe Marumani", "batter", 1, 0.96, 0, false),
      p("Craig Ervine", "batter", 2, 1.00, 0, false),
      p("Brian Bennett", "allrounder", 3, 0.96, 0.86, true),
      p("Sikandar Raza", "allrounder", 4, 1.08, 1.06, true, { isCaptain: true }),
      p("Sean Williams", "allrounder", 5, 1.02, 0.94, true),
      p("Ryan Burl", "allrounder", 6, 0.96, 0.92, true),
      p("Clive Madande", "wicketkeeper", 7, 0.92, 0, false, { isWicketkeeper: true }),
      p("Luke Jongwe", "bowler", 8, 0.82, 0.94, true),
      p("Richard Ngarava", "bowler", 9, 0.70, 1.02, true),
      p("Blessing Muzarabani", "bowler", 10, 0.68, 1.06, true),
      p("Tendai Chatara", "bowler", 11, 0.68, 0.96, true),
    ],
  },
  {
    id: "ire",
    code: "IRE",
    name: "Ireland",
    membership: "full",
    colors: { primary: "#16A34A", secondary: "#0F172A", jersey: "#16A34A", collar: "#0F172A" },
    captain: "Paul Stirling",
    wicketkeeper: "Lorcan Tucker",
    homeVenues: ["Malahide Cricket Club, Dublin", "Stormont, Belfast"],
    players: [
      p("Paul Stirling", "batter", 1, 1.06, 0, false, { isCaptain: true }),
      p("Andy Balbirnie", "batter", 2, 1.00, 0, false),
      p("Lorcan Tucker", "wicketkeeper", 3, 1.00, 0, false, { isWicketkeeper: true }),
      p("Harry Tector", "batter", 4, 1.04, 0, false),
      p("Curtis Campher", "allrounder", 5, 0.98, 0.96, true),
      p("George Dockrell", "allrounder", 6, 0.94, 0.92, true),
      p("Mark Adair", "allrounder", 7, 0.88, 1.04, true),
      p("Gareth Delany", "allrounder", 8, 0.88, 0.96, true),
      p("Barry McCarthy", "bowler", 9, 0.76, 1.00, true),
      p("Josh Little", "bowler", 10, 0.70, 1.08, true),
      p("Craig Young", "bowler", 11, 0.68, 0.96, true),
    ],
  },
  // --- Associate Nations ---
  {
    id: "nep",
    code: "NEP",
    name: "Nepal",
    membership: "associate",
    colors: { primary: "#DC2626", secondary: "#1D4ED8", jersey: "#1D4ED8", collar: "#DC2626" },
    captain: "Rohit Paudel",
    wicketkeeper: "Aasif Sheikh",
    homeVenues: ["TU Cricket Ground, Kirtipur"],
    players: [
      p("Kushal Bhurtel", "batter", 1, 0.98, 0, false),
      p("Aasif Sheikh", "wicketkeeper", 2, 0.98, 0, false, { isWicketkeeper: true }),
      p("Rohit Paudel", "batter", 3, 1.02, 0, false, { isCaptain: true }),
      p("Dipendra Singh Airee", "allrounder", 4, 1.06, 0.98, true),
      p("Kushal Malla", "allrounder", 5, 0.98, 0.88, true),
      p("Gulsan Jha", "allrounder", 6, 0.92, 0.94, true),
      p("Sompal Kami", "allrounder", 7, 0.88, 0.98, true),
      p("Karan KC", "bowler", 8, 0.84, 0.98, true),
      p("Sandeep Lamichhane", "bowler", 9, 0.70, 1.10, true),
      p("Lalit Rajbanshi", "bowler", 10, 0.68, 0.96, true),
      p("Abinash Bohara", "bowler", 11, 0.66, 0.94, true),
    ],
  },
  {
    id: "ned",
    code: "NED",
    name: "Netherlands",
    membership: "associate",
    colors: { primary: "#EA580C", secondary: "#1E3A8A", jersey: "#F97316", collar: "#1E3A8A" },
    captain: "Scott Edwards",
    wicketkeeper: "Scott Edwards",
    homeVenues: ["VRA Cricket Ground, Amstelveen", "Sportpark Westvliet, The Hague"],
    players: [
      p("Max O'Dowd", "batter", 1, 1.00, 0, false),
      p("Michael Levitt", "batter", 2, 0.98, 0, false),
      p("Vikramjit Singh", "batter", 3, 0.94, 0, false),
      p("Bas de Leede", "allrounder", 4, 1.02, 1.02, true),
      p("Scott Edwards", "wicketkeeper", 5, 1.02, 0, false, { isCaptain: true, isWicketkeeper: true }),
      p("Sybrand Engelbrecht", "batter", 6, 0.94, 0, false),
      p("Logan van Beek", "allrounder", 7, 0.88, 1.00, true),
      p("Roelof van der Merwe", "allrounder", 8, 0.86, 1.00, true),
      p("Tim Pringle", "bowler", 9, 0.76, 0.96, true),
      p("Paul van Meekeren", "bowler", 10, 0.70, 1.02, true),
      p("Aryan Dutt", "bowler", 11, 0.70, 0.96, true),
    ],
  },
  {
    id: "sco",
    code: "SCO",
    name: "Scotland",
    membership: "associate",
    colors: { primary: "#1E3A8A", secondary: "#6366F1", jersey: "#1E3A8A", collar: "#93C5FD" },
    captain: "Richie Berrington",
    wicketkeeper: "Matthew Cross",
    homeVenues: ["The Grange Club, Edinburgh"],
    players: [
      p("George Munsey", "batter", 1, 1.04, 0, false),
      p("Michael Jones", "batter", 2, 0.96, 0, false),
      p("Brandon McMullen", "allrounder", 3, 1.02, 0.96, true),
      p("Richie Berrington", "batter", 4, 1.02, 0, false, { isCaptain: true }),
      p("Matthew Cross", "wicketkeeper", 5, 0.96, 0, false, { isWicketkeeper: true }),
      p("Michael Leask", "allrounder", 6, 0.94, 0.96, true),
      p("Chris Greaves", "allrounder", 7, 0.88, 0.96, true),
      p("Mark Watt", "bowler", 8, 0.78, 1.02, true),
      p("Safyaan Sharif", "bowler", 9, 0.74, 0.98, true),
      p("Brad Wheal", "bowler", 10, 0.68, 1.00, true),
      p("Chris Sole", "bowler", 11, 0.68, 0.94, true),
    ],
  },
  {
    id: "usa",
    code: "USA",
    name: "United States",
    membership: "associate",
    colors: { primary: "#1E3A8A", secondary: "#DC2626", jersey: "#1E3A8A", collar: "#DC2626" },
    captain: "Monank Patel",
    wicketkeeper: "Monank Patel",
    homeVenues: ["Grand Prairie Stadium, Dallas", "Central Broward Park, Lauderhill"],
    players: [
      p("Steven Taylor", "allrounder", 1, 0.98, 0.86, true),
      p("Monank Patel", "wicketkeeper", 2, 1.02, 0, false, { isCaptain: true, isWicketkeeper: true }),
      p("Andries Gous", "batter", 3, 1.04, 0, false),
      p("Aaron Jones", "batter", 4, 1.02, 0, false),
      p("Nitish Kumar", "batter", 5, 0.96, 0, false),
      p("Corey Anderson", "allrounder", 6, 1.00, 0.94, true),
      p("Harmeet Singh", "allrounder", 7, 0.90, 0.98, true),
      p("Shadley van Schalkwyk", "allrounder", 8, 0.84, 0.94, true),
      p("Jasdeep Singh", "bowler", 9, 0.72, 0.96, true),
      p("Saurabh Netravalkar", "bowler", 10, 0.68, 1.06, true),
      p("Ali Khan", "bowler", 11, 0.68, 1.02, true),
    ],
  },
  {
    id: "can",
    code: "CAN",
    name: "Canada",
    membership: "associate",
    colors: { primary: "#DC2626", secondary: "#FFFFFF", jersey: "#DC2626", collar: "#FFFFFF" },
    captain: "Saad Bin Zafar",
    wicketkeeper: "Shreyas Movva",
    homeVenues: ["Maple Leaf North-West Ground, King City"],
    players: [
      p("Aaron Johnson", "batter", 1, 0.98, 0, false),
      p("Navneet Dhaliwal", "batter", 2, 0.98, 0, false),
      p("Pargat Singh", "batter", 3, 0.94, 0, false),
      p("Nicholas Kirton", "batter", 4, 1.00, 0, false),
      p("Shreyas Movva", "wicketkeeper", 5, 0.92, 0, false, { isWicketkeeper: true }),
      p("Harsh Thaker", "allrounder", 6, 0.92, 0.92, true),
      p("Saad Bin Zafar", "allrounder", 7, 0.86, 1.00, true, { isCaptain: true }),
      p("Dillon Heyliger", "allrounder", 8, 0.82, 0.98, true),
      p("Kaleem Sana", "bowler", 9, 0.68, 1.00, true),
      p("Jeremy Gordon", "bowler", 10, 0.68, 0.94, true),
      p("Junaid Siddiqui", "bowler", 11, 0.66, 0.92, true),
    ],
  },
  {
    id: "uae",
    code: "UAE",
    name: "UAE",
    membership: "associate",
    colors: { primary: "#0F172A", secondary: "#16A34A", jersey: "#1E293B", collar: "#DC2626" },
    captain: "Muhammad Waseem",
    wicketkeeper: "Vriitya Aravind",
    homeVenues: ["Dubai International Stadium, Dubai", "Sheikh Zayed Stadium, Abu Dhabi"],
    players: [
      p("Muhammad Waseem", "batter", 1, 1.06, 0, false, { isCaptain: true }),
      p("Alishan Sharafu", "batter", 2, 0.96, 0, false),
      p("Vriitya Aravind", "wicketkeeper", 3, 0.98, 0, false, { isWicketkeeper: true }),
      p("Asif Khan", "batter", 4, 0.98, 0, false),
      p("Basil Hameed", "allrounder", 5, 0.92, 0.90, true),
      p("Aayan Afzal Khan", "allrounder", 6, 0.88, 0.98, true),
      p("Ali Naseer", "allrounder", 7, 0.86, 0.96, true),
      p("Sanchit Sharma", "bowler", 8, 0.74, 0.92, true),
      p("Junaid Siddique", "bowler", 9, 0.70, 1.02, true),
      p("Zahoor Khan", "bowler", 10, 0.68, 0.98, true),
      p("Karthik Meiyappan", "bowler", 11, 0.68, 0.96, true),
    ],
  },
  {
    id: "oma",
    code: "OMA",
    name: "Oman",
    membership: "associate",
    colors: { primary: "#DC2626", secondary: "#15803D", jersey: "#B91C1C", collar: "#15803D" },
    captain: "Aqib Ilyas",
    wicketkeeper: "Pratik Athavale",
    homeVenues: ["Al Amerat Cricket Ground, Muscat"],
    players: [
      p("Kashyap Prajapati", "batter", 1, 0.94, 0, false),
      p("Pratik Athavale", "wicketkeeper", 2, 0.92, 0, false, { isWicketkeeper: true }),
      p("Aqib Ilyas", "allrounder", 3, 1.02, 0.98, true, { isCaptain: true }),
      p("Zeeshan Maqsood", "allrounder", 4, 0.96, 0.96, true),
      p("Ayaan Khan", "allrounder", 5, 0.94, 0.92, true),
      p("Khalid Kail", "batter", 6, 0.90, 0, false),
      p("Mehran Khan", "allrounder", 7, 0.88, 0.96, true),
      p("Fayyaz Butt", "bowler", 8, 0.74, 0.94, true),
      p("Shakeel Ahmed", "bowler", 9, 0.68, 0.98, true),
      p("Kaleemullah", "bowler", 10, 0.68, 0.94, true),
      p("Bilal Khan", "bowler", 11, 0.66, 1.02, true),
    ],
  },
  {
    id: "nam",
    code: "NAM",
    name: "Namibia",
    membership: "associate",
    colors: { primary: "#1E3A8A", secondary: "#DC2626", jersey: "#1E3A8A", collar: "#FACC15" },
    captain: "Gerhard Erasmus",
    wicketkeeper: "Zane Green",
    homeVenues: ["Wanderers Cricket Ground, Windhoek"],
    players: [
      p("Michael van Lingen", "batter", 1, 0.96, 0, false),
      p("Nikolaas Davin", "batter", 2, 0.94, 0, false),
      p("Jan Frylinck", "allrounder", 3, 0.98, 0.96, true),
      p("Gerhard Erasmus", "allrounder", 4, 1.04, 0.98, true, { isCaptain: true }),
      p("JJ Smit", "allrounder", 5, 1.00, 0.96, true),
      p("David Wiese", "allrounder", 6, 1.02, 0.98, true),
      p("Zane Green", "wicketkeeper", 7, 0.90, 0, false, { isWicketkeeper: true }),
      p("Ruben Trumpelmann", "bowler", 8, 0.78, 1.04, true),
      p("Bernard Scholtz", "bowler", 9, 0.70, 1.02, true),
      p("Tangeni Lungameni", "bowler", 10, 0.68, 0.96, true),
      p("Ben Shikongo", "bowler", 11, 0.66, 0.92, true),
    ],
  },
];

export function buildPlayerId(teamCode: string, name: string): string {
  const slug = name
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");
  return `${teamCode.toLowerCase()}-${slug}`;
}

function ensureTeamPlayerIds(team: InternationalTeam): InternationalTeam {
  const code = team.code.toUpperCase();
  return {
    ...team,
    code,
    players: team.players.map((pl) => {
      const id = pl.id?.trim() || buildPlayerId(code, pl.name);
      return {
        ...pl,
        id,
        imageUrl: pl.imageUrl?.trim() || PLAYER_IMAGES[id] || null,
      };
    }),
  };
}

const TEAM_MAP = new Map<string, InternationalTeam>(
  INTERNATIONAL_TEAMS.map((t) => [t.code.toUpperCase(), ensureTeamPlayerIds(t)]),
);

const DEFAULT_TEAM_CODES = new Set<string>(INTERNATIONAL_TEAMS.map((t) => t.code.toUpperCase()));

export function listInternationalTeams(): InternationalTeam[] {
  return Array.from(TEAM_MAP.values());
}

export function getTeamByCode(code: string): InternationalTeam {
  return TEAM_MAP.get(code.toUpperCase()) ?? Array.from(TEAM_MAP.values())[0];
}

export function hasTeamCode(code: string): boolean {
  return TEAM_MAP.has(code.toUpperCase());
}

export function upsertTeamOverride(team: InternationalTeam): InternationalTeam {
  const code = team.code.toUpperCase();
  const normalized: InternationalTeam = ensureTeamPlayerIds({
    ...team,
    id: team.id || code.toLowerCase(),
    code,
    enabled: team.enabled !== false,
    players: [...team.players].sort((a, b) => a.battingOrder - b.battingOrder),
  });
  TEAM_MAP.set(code, normalized);
  return normalized;
}

export function listEnabledTeamCodes(): string[] {
  const enabled = Array.from(TEAM_MAP.values())
    .filter((t) => t.enabled !== false)
    .map((t) => t.code);
  return enabled.length >= 2 ? enabled : Array.from(TEAM_MAP.keys()).slice(0, 2);
}

export function setTeamEnabledState(code: string, enabled: boolean): InternationalTeam | null {
  const upper = code.toUpperCase();
  const existing = TEAM_MAP.get(upper);
  if (!existing) return null;
  if (!enabled) {
    const remainingEnabled = Array.from(TEAM_MAP.values()).filter(
      (t) => t.code !== upper && t.enabled !== false,
    ).length;
    if (remainingEnabled < 2) {
      throw new Error("At least 2 international teams must remain enabled for match rotation");
    }
  }
  const updated: InternationalTeam = { ...existing, enabled };
  TEAM_MAP.set(upper, updated);
  return updated;
}

export function removeTeamOverride(code: string): boolean {
  const upper = code.toUpperCase();
  const orig = INTERNATIONAL_TEAMS.find((t) => t.code.toUpperCase() === upper);
  if (orig) {
    TEAM_MAP.set(upper, orig);
    return true;
  }
  return TEAM_MAP.delete(upper);
}

export function isDefaultTeamCode(code: string): boolean {
  return DEFAULT_TEAM_CODES.has(code.toUpperCase());
}

export function getSquadForInternationalTeam(code: string): {
  batters: readonly string[];
  bowlers: readonly string[];
} {
  const team = getTeamByCode(code);
  const sorted = [...team.players].sort((a, b) => a.battingOrder - b.battingOrder);
  const batters = sorted.map((pl) => pl.name);
  const bowlers = sorted.filter((pl) => pl.canBowl).map((pl) => pl.name);
  return { batters, bowlers };
}

export function getPlayerAttributes(teamCode: string, playerName: string): {
  batRating: number;
  bowlRating: number;
} {
  const team = getTeamByCode(teamCode);
  const found = team.players.find((pl) => pl.name === playerName);
  return {
    batRating: found?.batRating ?? 1.0,
    bowlRating: found?.bowlRating ?? 1.0,
  };
}

export function pickVenueForFixture(teamACode: string, teamBCode: string, rng = Math.random): string {
  const teamA = getTeamByCode(teamACode);
  const teamB = getTeamByCode(teamBCode);
  const pool = [...teamA.homeVenues, ...teamB.homeVenues];
  if (pool.length === 0) return "Neutral International Stadium";
  return pool[Math.floor(rng() * pool.length)];
}

export function simulateToss(
  teamACode: string,
  teamBCode: string,
  rng = Math.random,
): TossResult {
  const winner = rng() < 0.5 ? teamACode : teamBCode;
  const loser = winner === teamACode ? teamBCode : teamACode;
  const decision: "bat" | "bowl" = rng() < 0.5 ? "bat" : "bowl";
  const battingFirst = decision === "bat" ? winner : loser;
  const bowlingFirst = decision === "bat" ? loser : winner;
  const winnerName = getTeamByCode(winner).name;
  return {
    winner,
    decision,
    battingFirst,
    bowlingFirst,
    summary: `${winnerName} won the toss and opted to ${decision} first`,
  };
}

function matchupKey(a: string, b: string): string {
  return [a.toUpperCase(), b.toUpperCase()].sort().join("::");
}

/**
 * Generates balanced round-robin style fixtures across all 20 teams:
 * - Never pairs a team against itself
 * - Never repeats the immediately previous matchup
 * - Prioritizes teams with fewer recent appearances so every team rotates fairly
 */
export function pickNextFixture(params: {
  previousMatchup?: { teamA: string; teamB: string } | null;
  recentPairs?: Array<{ teamA: string; teamB: string }>;
  eligibleCodes?: string[];
  rng?: () => number;
}): FixtureProposal {
  const rng = params.rng ?? Math.random;
  const pool =
    params.eligibleCodes && params.eligibleCodes.length >= 2
      ? params.eligibleCodes.map((c) => c.toUpperCase())
      : listEnabledTeamCodes();
  const codes = Array.from(new Set(pool));

  const playCounts = new Map<string, number>();
  for (const c of codes) playCounts.set(c, 0);
  const seenRecentPairs = new Set<string>();

  for (const pair of params.recentPairs ?? []) {
    playCounts.set(pair.teamA, (playCounts.get(pair.teamA) ?? 0) + 1);
    playCounts.set(pair.teamB, (playCounts.get(pair.teamB) ?? 0) + 1);
    seenRecentPairs.add(matchupKey(pair.teamA, pair.teamB));
  }

  const prevKey = params.previousMatchup
    ? matchupKey(params.previousMatchup.teamA, params.previousMatchup.teamB)
    : null;

  // Sort teams by fewest plays, breaking ties randomly so rotation stays fresh.
  const ranked = [...codes]
    .map((code) => ({ code, plays: playCounts.get(code) ?? 0, tie: rng() }))
    .sort((a, b) => a.plays - b.plays || a.tie - b.tie)
    .map((x) => x.code);

  // Pick teamA from the least-played pool (favoring full members slightly in first picks if tied)
  const teamA = ranked[0];
  let teamB: string | null = null;

  for (const candidate of ranked.slice(1)) {
    const key = matchupKey(teamA, candidate);
    if (key === prevKey) continue;
    if (!seenRecentPairs.has(key)) {
      teamB = candidate;
      break;
    }
  }

  if (!teamB) {
    teamB =
      ranked.slice(1).find((c) => matchupKey(teamA, c) !== prevKey) ??
      codes.find((c) => c !== teamA)!;
  }

  const venue = pickVenueForFixture(teamA, teamB, rng);
  return { teamA, teamB, venue };
}

export function generateFixtureQueue(params: {
  count: number;
  initialPrevious?: { teamA: string; teamB: string } | null;
  recentPairs?: Array<{ teamA: string; teamB: string }>;
  eligibleCodes?: string[];
  rng?: () => number;
}): FixtureProposal[] {
  const queue: FixtureProposal[] = [];
  const rollingRecent = [...(params.recentPairs ?? [])];
  let prev = params.initialPrevious ?? null;

  for (let i = 0; i < params.count; i++) {
    const next = pickNextFixture({
      previousMatchup: prev,
      recentPairs: rollingRecent,
      eligibleCodes: params.eligibleCodes,
      rng: params.rng,
    });
    queue.push(next);
    rollingRecent.push(next);
    prev = next;
  }

  return queue;
}
