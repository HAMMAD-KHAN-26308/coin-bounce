class BlogDetailsDTO {
  constructor(blog) {
    this._id = blog._id;
    this.content = blog.content;
    this.title = blog.title;
    this.photo = blog.photoPath;
    this.createdAt = blog.createdAt ? new Date(blog.createdAt).toLocaleString() : null;
    this.authorName = blog.author.name;
    this.authorUsername = blog.author.username;
  }
}
module.exports = BlogDetailsDTO;
