import { type CourseWeek, examTime } from "../../utils/courseWeek";
import { EXAM } from "../../utils/session";
import type { FinalExam } from "../../utils/types";
import LabeledFact from "./LabeledFact";
import type { Size } from "./HostWeek";

type Props = {
  size: Size;
  exams: FinalExam[];
  week: CourseWeek;
  chosen: string[];
  /** When they all are, while nobody knows more. */
  finals?: string;
};

/** The final exam of the person, or those of all sections while it is not known which is theirs. */
export default function ExamFact({ size, exams, week, chosen, finals }: Props) {
  const own = exams.filter(
    ({ sections }) =>
      chosen.length > 0 &&
      (sections.length === 0 || sections.some((section) => chosen.includes(section))),
  );
  const shown = own.length > 0 ? own : exams;
  if (shown.length === 0 && !finals) return null;
  return (
    <LabeledFact size={size} label={EXAM}>
      {shown.length === 0 && (
        <>
          <p className="text-muted">Not scheduled yet</p>
          <p className="text-faint">Finals are {finals}</p>
        </>
      )}
      {shown.map((exam) => (
        <div key={`${exam.start} ${exam.sections.join()}`}>
          {own.length === 0 && exam.sections.length > 0 && (
            <b className="font-semibold">{exam.sections.join(", ")}</b>
          )}
          <p>{examTime(exam, week)}</p>
          {exam.room && <p className="text-faint">{exam.room}</p>}
        </div>
      ))}
    </LabeledFact>
  );
}
