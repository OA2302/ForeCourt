import { isImageLogo } from '../lib/image';

/**
 * A dealership's mark, wherever it appears. `logo` holds either an emoji or a
 * URL to an uploaded image, so every place that shows a mark renders this and
 * neither knows nor cares which one a tenant chose.
 *
 * Keeps whatever class the caller was already using (.store-logo, .side-mark,
 * .store-card-mark …) so the sizing and tint stay exactly as they were.
 */
export default function Mark({ dealership, logo, className = '', style, alt, ...rest }) {
  const value = logo ?? dealership?.logo ?? '🚘';
  const name = dealership?.name;

  if (isImageLogo(value)) {
    return (
      <span className={`${className} mark-img`} style={style} {...rest}>
        <img src={value} alt={alt ?? (name ? `${name} logo` : 'Dealership logo')} />
      </span>
    );
  }

  // An unlabelled emoji is decoration — the dealership name is always next to it.
  const label = alt ?? (name ? `${name} mark` : null);
  return (
    <span
      className={className}
      style={style}
      {...(label ? { role: 'img', 'aria-label': label } : { 'aria-hidden': true })}
      {...rest}
    >
      {value}
    </span>
  );
}
