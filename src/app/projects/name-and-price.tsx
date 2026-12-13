/** "name · price" with each part in its own bidi isolate, so a name ending in English or digits does not pull the price into it. */
export function NameAndPrice({ name, price }: { name: string; price: string }) {
  return (
    <>
      <bdi>{name}</bdi>
      {price && (
        <>
          {" · "}
          <bdi>{price}</bdi>
        </>
      )}
    </>
  );
}
