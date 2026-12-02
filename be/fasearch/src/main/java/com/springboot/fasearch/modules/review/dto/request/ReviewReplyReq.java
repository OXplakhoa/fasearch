package com.springboot.fasearch.modules.review.dto.request;

import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.Size;
import lombok.Getter;
import lombok.NoArgsConstructor;
import lombok.Setter;

@Getter
@Setter
@NoArgsConstructor
public class ReviewReplyReq {
    @NotBlank(message = "Nội dung phản hồi không được để trống")
    @Size(max = 1000, message = "Phản hồi tối đa 1000 ký tự")
    private String body;
}
