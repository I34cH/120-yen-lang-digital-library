// Title band that opens inner static pages (About, Services, Contact).
export default function PageBand({
  title,
  lead,
  image,
  imageSrcSet,
  imageAlt = "",
  imageSizes = "(max-width: 960px) 100vw, 560px",
  imageWidth = 1200,
  imageHeight = 800,
  children,
}) {
  return (
    <section className="band">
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
              alt={imageAlt}
            />
          </div>
        )}
      </div>
    </section>
  );
}
