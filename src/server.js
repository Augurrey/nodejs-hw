import 'dotenv/config';
import express from 'express';
import cors from 'cors';
import { errors } from 'celebrate';
import { connectMongoDB } from './db/connectMongoDB.js';
import { errorHandler } from './middleware/errorHandler.js';
import { notFoundHandler } from './middleware/notFoundHandler.js';
import notesRoutes from './routes/notesRoutes.js';
import authRoutes from './routes/authRoutes.js';
import userRoutes from './routes/userRoutes.js';
import { logger } from './middleware/logger.js';
import cookieParser from 'cookie-parser';

const app = express();
const PORT = process.env.PORT ?? 3000;
const frontendOrigin = process.env.FRONTEND_DOMAIN
  ? new URL(process.env.FRONTEND_DOMAIN).origin
  : null;

app.use(logger);
app.use(express.json());
app.use(
  cors((req, callback) => {
    callback(null, {
      origin: true,
      credentials:
        frontendOrigin !== null && req.get('Origin') === frontendOrigin,
    });
  }),
);
app.use(cookieParser());

app.use(authRoutes);
app.use(notesRoutes);
app.use(userRoutes);

app.use(notFoundHandler);

app.use(errors());

app.use(errorHandler);

await connectMongoDB();

app.listen(PORT, () => {
  console.log(`Server is running on port ${PORT}`);
});
