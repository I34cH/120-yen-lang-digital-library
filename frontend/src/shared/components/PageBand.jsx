// Compact full-bleed photographic title band for inner pages (About, Services, Contact),
// matching major university library subpage heroes (Harvard / Oxford Bodleian / MIT)
// with a directional scrim that guarantees WCAG AAA contrast over the photograph.
export default function PageBand({
  title,
  lead,
  image,
  imageSrcSet,
  imageAlt = "",
  imageSizes = "100vw",
  imageWidth = 1200,
  imageHeight = 800,
  imageFocus = "center",
  children,
}) {
  const bandClass = image ? `band band--photo band--focus-${imageFocus}` : "band";
  return (
    <section className={bandClass}>
      {image && (
        <>
          <div className="band__bg">
            <img
              src={image}
              srcSet={imageSrcSet}
              sizes={imageSrcSet ? imageSizes : undefined}
              width={imageWidth}
              height={imageHeight}
              alt={imageAlt}
              fetchPriority="high"
            />
          </div>
          <div className="band__scrim" aria-hidden="true" />
        </>
      )}
      <div className="wrap">
        <div className="band__copy">
          <h1 className="band__title">{title}</h1>
          {lead && <p className="band__lead">{lead}</p>}
          {children}
        </div>
      </div>
    </section>
  );
}
