class CommentDto {
  constructor(comment) {
    this._id = comment._id;
    this.createdAt = comment.createdAt;
    this.content = comment.content;
    this.authorUsername = comment.author.username;
    this.authorPhotoPath = comment.author.photoPath;
  }
}

module.exports = CommentDto;
