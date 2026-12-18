import React from 'react';
import { splitBytes, splitSpeed } from '../../utils/format';

interface NumericPairProps {
  value: string;
  unit: string;
  className?: string;
  valueClassName?: string;
  unitClassName?: string;
  dataRole?: string;
}

/**
 * Separates numeric value and unit into distinct baseline-aligned spans
 * with non-breaking spacing and strict tabular lining numerals.
 */
export const NumericPair: React.FC<NumericPairProps> = ({
  value,
  unit,
  className = '',
  valueClassName = '',
  unitClassName = '',
  dataRole,
}) => (
  <span
    className={`inline-flex items-baseline whitespace-nowrap type-numeric ${className}`}
    data-role={dataRole}
  >
    <span className={valueClassName}>{value}</span>
    <span className={`ml-[0.32em] ${unitClassName}`}>{unit}</span>
  </span>
);

export const ByteValue: React.FC<{
  bytes: number;
  className?: string;
  dataRole?: string;
}> = ({ bytes, className = '', dataRole = 'data-size' }) => {
  const { value, unit } = splitBytes(bytes);
  return <NumericPair value={value} unit={unit} className={className} dataRole={dataRole} />;
};

export const SpeedValue: React.FC<{
  bytesPerSec: number;
  className?: string;
  dataRole?: string;
}> = ({ bytesPerSec, className = '', dataRole = 'data-speed' }) => {
  const { value, unit } = splitSpeed(bytesPerSec);
  return <NumericPair value={value} unit={unit} className={className} dataRole={dataRole} />;
};
