const BATTER_STYLES: Record<string, string> = {
  "Rohit Sharma": "RHB",
  "Yashasvi Jaiswal": "LHB",
  "Virat Kohli": "RHB",
  "Suryakumar Yadav": "RHB",
  "Rishabh Pant": "LHB",
  "Hardik Pandya": "RHB",
  "Ravindra Jadeja": "LHB",
  "Axar Patel": "LHB",
  "Kuldeep Yadav": "LHB",
  "Jasprit Bumrah": "RHB",
  "Arshdeep Singh": "LHB",
  "Travis Head": "LHB",
  "Mitchell Marsh": "RHB",
  "Steve Smith": "RHB",
  "Glenn Maxwell": "RHB",
  "Marcus Stoinis": "RHB",
  "Tim David": "RHB",
  "Josh Inglis": "RHB",
  "Pat Cummins": "RHB",
  "Mitchell Starc": "LHB",
  "Adam Zampa": "RHB",
  "Josh Hazlewood": "LHB",
};

const BOWLER_STYLES: Record<string, string> = {
  "Jasprit Bumrah": "RF",
  "Arshdeep Singh": "LFM",
  "Hardik Pandya": "RFM",
  "Kuldeep Yadav": "LAC",
  "Axar Patel": "SLO",
  "Ravindra Jadeja": "SLO",
  "Mitchell Starc": "LF",
  "Josh Hazlewood": "RFM",
  "Pat Cummins": "RFM",
  "Adam Zampa": "LBG",
  "Glenn Maxwell": "OB",
  "Marcus Stoinis": "RM",
};

export function getBatterStyle(name: string): string {
  return BATTER_STYLES[name] ?? "BAT";
}

export function getBowlerStyle(name: string): string {
  return BOWLER_STYLES[name] ?? "BOWL";
}
