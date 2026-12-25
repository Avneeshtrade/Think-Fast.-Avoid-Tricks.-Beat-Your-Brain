import { EXAM_GROUP_LABELS, EXAM_GROUPS, EXAMS, type ExamGroup } from '../../shared/exams';

interface ExamSelectProps {
  value: string;
  /** Text of the empty option. */
  allLabel: string;
  /** Only list exams of this type. */
  group?: ExamGroup | '';
  disabled?: boolean;
  onChange: (examId: string) => void;
}

/** Dropdown with every exam and subject, grouped by type. */
export function ExamSelect({ value, allLabel, group, disabled, onChange }: ExamSelectProps) {
  return (
    <select value={value} disabled={disabled} onChange={(event) => onChange(event.target.value)} aria-label="Exam or subject">
      <option value="">{allLabel}</option>
      {EXAM_GROUPS.filter((id) => !group || id === group).map((id) => (
        <optgroup key={id} label={EXAM_GROUP_LABELS[id]}>
          {EXAMS.filter((exam) => exam.group === id).map((exam) => (
            <option key={exam.id} value={exam.id}>
              {exam.name}
            </option>
          ))}
        </optgroup>
      ))}
    </select>
  );
}
