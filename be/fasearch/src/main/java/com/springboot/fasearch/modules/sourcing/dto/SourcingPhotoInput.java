package com.springboot.fasearch.modules.sourcing.dto;

import jakarta.validation.Valid;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.Size;

public record SourcingPhotoInput(
        @NotBlank @Size(max = 500) String imageUrl,
        @Valid CropRectDto crop) {
}
