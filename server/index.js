const app = require('./app');

const PORT = process.env.PORT || 3000;

app.listen(PORT, () => {
  console.log(`Server running on port ${PORT}`);
  console.log(`Navigate to http://localhost:${PORT}/ to make requests`);
  console.log(`View logs at http://localhost:${PORT}/logs`);
});