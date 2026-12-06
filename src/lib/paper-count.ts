type StudentAnswer = {code:string; alias:string; submitted:boolean; answers:number[][]|null};

export function questionTally(students:StudentAnswer[], draft:Record<string,number[]>, index:number) {
  const counts = [0,0,0,0];
  const missing:string[] = [];
  const unknown:string[] = [];
  for (const student of students) {
    if (student.submitted && student.answers === null) {
      unknown.push(student.alias);
      continue;
    }
    const answer = student.submitted ? student.answers?.[index]?.[0] : draft[student.code]?.[index];
    if (answer !== undefined && Number.isInteger(answer) && answer >= 0 && answer < 4) counts[answer]++;
    else missing.push(student.alias);
  }
  return {counts, answered:counts.reduce((a,b)=>a+b,0), missing, unknown};
}
