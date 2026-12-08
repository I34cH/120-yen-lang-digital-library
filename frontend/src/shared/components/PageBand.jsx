// Title band that opens every inner page.
// "compact" is for task pages such as Search, where the results should start higher up.
export default function PageBand({
  title,
  lead,
  image,
  imageSrcSet,
  imageSizes = "(max-width: 960px) 100vw, 560px",
  imageWidth = 1200,
  imageHeight = 800,
  compact,
  children,
}) {
  const className = ["band", compact && "band--compact"].filter(Boolean).join(" ");
  return (
    <section className={className}>
      <div className={image ? "wrap band__grid" : "wrap"}>
        <div className="band__copy">
          <h1 className="band__title">{title}</h1>
          {lead && <p className="band__lead">{lead}</p>}
          {children}
        </div>
        {image && (
          <div className="band__media">
            <img
              className="band__image"
              src={image}
              srcSet={imageSrcSet}
              sizes={imageSrcSet ? imageSizes : undefined}
              width={imageWidth}
              height={imageHeight}
              alt=""
            />
          </div>
        )}
      </div>
    </section>
  );
}
