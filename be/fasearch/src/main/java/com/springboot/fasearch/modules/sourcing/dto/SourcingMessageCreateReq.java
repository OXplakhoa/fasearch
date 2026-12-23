package com.springboot.fasearch.modules.sourcing.dto;

import java.util.List;

import jakarta.validation.constraints.Size;
import lombok.Getter;
import lombok.Setter;

@Getter
@Setter
public class SourcingMessageCreateReq {

    @Size(max = 2000, message = "Tin nhắn tối đa 2000 ký tự.")
    private String body;

    @Size(max = 5, message = "Tối đa 5 ảnh mỗi tin nhắn.")
    private List<@Size(max = 500) String> imageUrls;
}
