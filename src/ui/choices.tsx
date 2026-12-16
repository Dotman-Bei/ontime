import './form.css';

interface ChoicesProps<T extends string> {
  legend: string;
  name: string;
  options: Record<T, string>;
  value: T;
  onPick: (value: T) => void;
}

/** A few choices, all visible. */
export function Choices<T extends string>({ legend, name, options, value, onPick }: ChoicesProps<T>) {
  return (
    <fieldset className="field">
      <legend>{legend}</legend>
      <div className="choices">
        {(Object.keys(options) as T[]).map((option) => (
          <label key={option} className="choice">
            <input type="radio" name={name} checked={value === option} onChange={() => onPick(option)} />
            {options[option]}
          </label>
        ))}
      </div>
    </fieldset>
  );
}
