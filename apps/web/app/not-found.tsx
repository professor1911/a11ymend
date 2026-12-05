export default function NotFound() {
  return (
    <>
      <h1>not found</h1>
      <p className="alert">error: no such page. scan results are deleted after 30 days.</p>
      <p>
        <a href="/">start a new scan</a>
      </p>
    </>
  );
}
