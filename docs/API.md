API Reference

Base URL (development): `http://localhost:5000/api`

## Posts

Read endpoints are public. Creating, updating, and deleting posts requires an
authenticated XCOM (`xcom`) user. The server stores uploaded pictures in
Cloudinary. Image uploads use multipart form data in the `images` field; each
post supports up to 10 images, each up to 10 MB.

- `GET /posts?page=1&limit=10`
  - Returns posts, newest first, with pagination metadata.
- `GET /posts/:id`
  - Returns one post, including its text and images.
- `POST /posts`
  - XCOM only. Body: `text` and optional repeated `images` files.
  - Response: `201 Created` with `{ success, post }`.
- `PUT /posts/:id`
  - XCOM only. Supports partial updates: optional `text`, optional new `images`
    to append, and optional `removeImageIds` (a JSON array of image subdocument
    IDs) to remove existing pictures.
  - Response: `200 OK` with `{ success, post }`; a `warning` is included if a
    removed image could not be deleted from Cloudinary.
- `DELETE /posts/:id`
  - XCOM only. Deletes the post and its Cloudinary images.
  - Response: `200 OK` with `{ success, message }`; a `warning` is included if
    an image could not be deleted from Cloudinary.
