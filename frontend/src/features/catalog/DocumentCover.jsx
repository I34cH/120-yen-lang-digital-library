import { buildApiUrl } from "../../core/apiClient.js";
import { DOC_TYPES } from "./docTypes.js";

// Academic book cover: renders uploaded cover image with explicit dimensions or typographic fallback.
export default function DocumentCover({ item, typeLabel }) {
  const docClass = DOC_TYPES.includes(item.doc_type) ? `doc-cover--${item.doc_type}` : "doc-cover--book";

  if (item.cover_url) {
    return (
      <div className={`doc-cover doc-cover--image ${docClass}`}>
        <img
          src={buildApiUrl(item.cover_url)}
          alt={item.title || typeLabel || ""}
          width="160"
          height="213"
          loading="lazy"
        />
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
        {(item.call_number || item.pub_year) && (
          <div className="doc-cover__foot">
            {item.call_number && <div className="doc-cover__code">{item.call_number}</div>}
            {item.pub_year && <div className="doc-cover__year">{item.pub_year}</div>}
          </div>
        )}
      </div>
    </div>
  );
}
