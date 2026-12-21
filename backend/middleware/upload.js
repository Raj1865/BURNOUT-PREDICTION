const multer = require('multer');
const { HttpError } = require('../utils/http');

const single = (field, megabytes, allowed, message) => multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: megabytes * 1024 * 1024, files: 1, fields: 5 },
  fileFilter: (req, file, done) => (allowed.test(file.originalname) ? done(null, true) : done(new HttpError(400, message)))
}).single(field);

module.exports = {
  spreadsheet: single('file', 2, /\.(xlsx|xls|csv)$/i, 'Upload an .xlsx, .xls or .csv file'),
  pdf: single('calendar', 8, /\.pdf$/i, 'Upload a PDF file')
};
