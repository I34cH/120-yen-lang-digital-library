import { DOC_TYPES } from "./docTypes.js";

// Square-cornered (0px) academic book cover with CERN ground shadow.
// Renders uploaded cover image when cover_url exists, or typographic cover by doc_type.
export default function DocumentCover({ item, typeLabel }) {
  const docClass = DOC_TYPES.includes(item.doc_type) ? `doc-cover--${item.doc_type}` : "doc-cover--book";

  if (item.cover_url) {
    return (
      <div className={`doc-cover doc-cover--image ${docClass}`}>
        <img src={item.cover_url} alt="" loading="lazy" />
      </div>
    );
  }

  return (
    <div className={`doc-cover ${docClass}`} aria-hidden="true">
      <span className="doc-cover__spine" />
      <div className="doc-cover__body">
        <span className="doc-cover__type">{typeLabel}</span>
        <span className="doc-cover__lines">
          <span />
          <span />
        </span>
        <div className="doc-cover__foot">
          {item.call_number && <span className="doc-cover__code">{item.call_number}</span>}
          {item.pub_year && <span className="doc-cover__year">{item.pub_year}</span>}
        </div>
      </div>
    </div>
  );
}
